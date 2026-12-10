import {
  caption, flag, identifier, integer, list, oneOfRows, record, uniqueRows, InputError,
} from "../registry/fields.js";
import { readLink } from "../registry/links.js";
import { readScope } from "../policy/scope.js";

export function readCitation(raw) {
  record(raw, "资料引用");
  return {
    id: identifier(raw.id, "引用编号"),
    label: caption(raw.label, "引用文字"),
    required: flag(raw.required, "是否必需"),
    link: readLink(raw.link),
  };
}

export function readArticle(raw) {
  record(raw, "帮助草案");
  return {
    id: identifier(raw.id, "文章编号"),
    title: caption(raw.title, "文章标题"),
    summary: caption(raw.summary, "摘要", 600),
    version: integer(raw.version, "编辑版次", 1, 1000000),
    scope: readScope(raw.scope),
    citations: uniqueRows(list(raw.citations, "资料引用", 80).map(readCitation), "引用"),
  };
}

export function editArticle(raw, changes) {
  const article = readArticle(raw);
  return readArticle({
    ...article,
    title: changes.title ?? article.title,
    summary: changes.summary ?? article.summary,
    scope: changes.scope ?? article.scope,
    version: article.version + 1,
  });
}

export function upsertCitation(raw, incoming) {
  const article = readArticle(raw);
  const citation = readCitation(incoming);
  const index = article.citations.findIndex(row => row.id === citation.id);
  if (index < 0) {
    article.citations.push(citation);
  } else {
    article.citations[index] = citation;
  }
  article.version += 1;
  return readArticle(article);
}

export function removeCitation(raw, id) {
  const article = readArticle(raw);
  oneOfRows(article.citations, id, "资料引用");
  article.citations = article.citations.filter(row => row.id !== id);
  article.version += 1;
  return readArticle(article);
}

export function shiftCitation(raw, id, step) {
  const article = readArticle(raw);
  oneOfRows(article.citations, id, "资料引用");
  integer(step, "移动方向", -1, 1);
  const index = article.citations.findIndex(row => row.id === id);
  const target = index + step;
  if (target < 0 || target >= article.citations.length || step === 0) {
    throw new InputError("资料引用", "已位于该方向的端点");
  }
  const [citation] = article.citations.splice(index, 1);
  article.citations.splice(target, 0, citation);
  article.version += 1;
  return readArticle(article);
}

export function unusedCitationId(article) {
  const known = new Set(article.citations.map(row => row.id));
  let number = 1;
  while (known.has("ref-" + number)) {
    number += 1;
  }
  return "ref-" + number;
}
