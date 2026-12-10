import { readArticle } from "./article.js";
import { contextFor, readScope } from "../policy/scope.js";
import { inspectLink, summarizeDecisions, reasonLabel } from "../policy/decision.js";
import { readLink } from "../registry/links.js";
import {
  caption, flag, identifier, integer, list, nextSerial, record, uniqueRows, InputError,
} from "../registry/fields.js";

export function reviewArticle(catalog, raw) {
  const article = readArticle(raw);
  const context = contextFor("help", article.scope);
  const rows = article.citations.map(citation => ({
    citation,
    decision: inspectLink(catalog, citation.link, context),
  }));
  const blockers = [];
  const omitted = [];
  const entries = [];
  for (const { citation, decision } of rows) {
    if (!decision.allowed) {
      const issue = {
        id: citation.id,
        label: citation.label,
        reasons: decision.reasons,
      };
      if (citation.required) {
        blockers.push(issue);
      } else {
        omitted.push(issue);
      }
      continue;
    }
    entries.push({
      id: citation.id,
      label: citation.label,
      required: citation.required,
      request: citation.link,
      destination: decision.destination,
      title: decision.title,
    });
  }
  if (entries.length === 0) {
    blockers.push({ id: article.id, label: article.title, reasons: ["no-content"] });
  }
  return {
    publishable: blockers.length === 0,
    article: article.id,
    version: article.version,
    revision: catalog.data.revision,
    rows,
    blockers,
    omitted,
    entries,
    summary: summarizeDecisions(rows.map(row => row.decision)),
  };
}

export function readEntry(raw) {
  record(raw, "正式引用");
  const destination = readLink(raw.destination);
  if (destination.kind !== "route") {
    throw new InputError("正式引用", "需要确定的目的页面");
  }
  return {
    id: identifier(raw.id, "正式引用编号"),
    label: caption(raw.label, "正式引用文字"),
    required: flag(raw.required, "正式引用必需性"),
    request: readLink(raw.request),
    destination,
    title: caption(raw.title, "目的地标题", 300),
  };
}

export function readIssue(raw) {
  record(raw, "核对意见");
  return {
    id: identifier(raw.id, "来源编号"),
    label: caption(raw.label, "来源名称", 300),
    reasons: list(raw.reasons, "原因", 10).map(item => identifier(item, "原因代码")),
  };
}

export function readEdition(raw) {
  record(raw, "正式版");
  const entries = uniqueRows(list(raw.entries, "正式引用", 80).map(readEntry), "正式引用");
  if (!entries.length) {
    throw new InputError("正式版", "至少需要一条可用引用");
  }
  return {
    article: identifier(raw.article, "正式文章编号"),
    issue: integer(raw.issue, "签发号", 1, 1000000),
    version: integer(raw.version, "草案版次", 1, 1000000),
    revision: integer(raw.revision, "签发登记册", 1, 1000000),
    title: caption(raw.title, "签发标题"),
    summary: caption(raw.summary, "签发摘要", 600),
    scope: readScope(raw.scope),
    entries,
    omitted: list(raw.omitted, "省略记录", 80).map(readIssue),
  };
}

export function latestEdition(editions, articleId) {
  let latest = null;
  for (const edition of editions) {
    if (edition.article !== articleId) continue;
    if (!latest || edition.issue > latest.issue) latest = edition;
  }
  return latest;
}

export function issueArticle(catalog, draft, editions) {
  const article = readArticle(draft);
  const review = reviewArticle(catalog, article);
  if (!review.publishable) {
    return { ok: false, review, edition: null };
  }
  const previous = latestEdition(editions, article.id);
  if (previous?.version === article.version && previous.revision === review.revision) {
    return { ok: true, review, edition: previous, reused: true };
  }
  const edition = readEdition({
    article: article.id,
    issue: nextSerial(editions, "issue"),
    version: article.version,
    revision: review.revision,
    scope: article.scope,
    title: article.title,
    summary: article.summary,
    entries: review.entries,
    omitted: review.omitted,
  });
  return { ok: true, review, edition, reused: false };
}

export function issueDescription(issue) {
  const reasons = issue.reasons.map(reasonLabel);
  return issue.label + " · " + reasons.join("，");
}
