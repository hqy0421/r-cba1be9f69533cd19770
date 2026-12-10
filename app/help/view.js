import { readArticle, unusedCitationId } from "./article.js";
import { latestEdition, reviewArticle } from "./publication.js";
import { linkLabel, destinationId } from "../registry/links.js";
import { scopeLabel } from "../policy/scope.js";
import { editionChanges } from "../policy/investigation.js";
import {
  button, checkbox, choiceList, element, folded, group, heading, input, labeled,
  panel, stats, status, submitForm, table, text, textarea, token,
} from "../desk/elements.js";
import { scopeEditor, linkEditor, decisionBadge, issuesTable } from "../desk/forms.js";

function articleEditor(ui, article) {
  const title = input(article.title, { maxLength: 140, required: true });
  const summary = textarea(article.summary, 3, 600);
  const scope = scopeEditor(article.scope);
  const fields = [
    labeled("文章标题", title),
    labeled("文章摘要", summary),
    ...scope.fields,
  ];
  const save = () => ui.run(() => ui.session.reviseArticle(article.id, {
    title: title.value,
    summary: summary.value,
    scope: scope.read(),
  }));
  return folded("编辑标题和读者范围", submitForm("保存草案", fields, save));
}

function citationForm(ui, article, existing) {
  const citation = existing ?? {
    id: unusedCitationId(article),
    label: "",
    required: true,
    link: { kind: "route", key: "", section: null },
  };
  const label = input(citation.label, { required: true, maxLength: 140 });
  const required = checkbox("发布文章时必需", citation.required, "required");
  const link = linkEditor(citation.link, ui.session.catalog);
  const fields = [
    labeled("引用文字", label),
    ...link.fields,
    required.label,
  ];
  function save() {
    ui.run(() => ui.session.saveCitation(article.id, {
      id: citation.id,
      label: label.value,
      required: required.node.checked,
      link: link.read(),
    }));
  }
  return submitForm(existing ? "更新这条引用" : "添加引用", fields, save);
}

function citationCard(ui, article, row, index) {
  const { citation, decision } = row;
  const card = element("li", "citation");
  const identity = group("stack",
    element("strong", "", citation.label),
    token(linkLabel(citation.link)),
  );
  card.append(group("spread", identity, decisionBadge(decision)));
  const evidence = decision.evidence.length ? " · 凭据 " + decision.evidence.join("、") : "";
  card.append(text((citation.required ? "必需引用" : "可省引用") + evidence, "muted"));
  if (decision.allowed) {
    card.append(text("已核对至 " + decision.title + " · " + destinationId(decision.destination)));
  }
  if (decision.succession) {
    const origin = decision.succession.from + (decision.succession.section ? "#" + decision.succession.section : "");
    const note = decision.succession.declared.length > 1
      ? "登记了多个承接去处：" + decision.succession.declared.join("、")
      : "沿登记的承接关系转自 " + origin;
    card.append(text(note, "muted"));
  }
  const move = step => ui.run(() => ui.session.moveCitation(article.id, citation.id, step));
  const controls = group("controls",
    button("上移", () => move(-1), { disabled: index === 0 }),
    button("下移", () => move(1), { disabled: index === article.citations.length - 1 }),
    button("移除", () => ui.run(() => ui.session.dropCitation(article.id, citation.id))),
  );
  card.append(folded("调整引用", citationForm(ui, article, citation), controls));
  return card;
}

function editionPane(ui, article) {
  const editions = ui.session.state.editions
    .filter(row => row.article === article.id)
    .sort((a, b) => b.issue - a.issue);
  if (!editions.length) {
    return panel("正式版本", text("这篇文章尚未签发。", "empty"));
  }
  const records = element("div", "stack");
  for (const [index, edition] of editions.entries()) {
    const links = table(
      ["引用文字", "签发目的地", "签发要求"],
      edition.entries.map(entry => [
        entry.label,
        group("stack", element("span", "", entry.title), token(destinationId(entry.destination))),
        entry.required ? "必需" : "可省",
      ]),
      "无正式引用",
    );
    const changes = editionChanges(editions[index + 1], edition);
    const comparison = table(
      ["变动", "引用", "原值", "签发值"],
      changes.map(change => [change.kind, change.label, change.from || "—", change.to || "—"]),
      "引用内容与上一正式版相同",
    );
    const body = folded(
      "签发 " + edition.issue + " · " + edition.title + " · " + scopeLabel(edition.scope),
      text(edition.summary),
      text("来自草案 " + edition.version + "，登记册 " + edition.revision, "muted"),
      links,
      folded("与前版核对", comparison),
      folded("签发时省略的引用", issuesTable(edition.omitted, "该版没有省略引用")),
    );
    records.append(body);
  }
  return panel("正式版本", records);
}

export function helpView(ui) {
  const { state, catalog } = ui.session;
  const article = ui.selected("article", state.articles);
  const records = state.articles.map(item => {
    const edition = latestEdition(state.editions, item.id);
    return {
      id: item.id,
      title: item.title,
      note: edition ? "正式版 " + edition.issue : "待首次签发",
    };
  });
  const list = choiceList(records, article?.id, id => ui.choose("article", id));
  if (!article) return panel("帮助中心", list);
  const draft = readArticle(article);
  const review = reviewArticle(catalog, draft);
  const citations = element("ol", "citations");
  for (const [index, row] of review.rows.entries()) {
    citations.append(citationCard(ui, draft, row, index));
  }
  if (!review.rows.length) citations.append(element("li", "empty", "草案中还没有引用"));
  const publish = button("签发文章", () => ui.run(() => ui.session.publish(draft.id)), {
    primary: true,
    id: "publish-article",
  });
  const lead = group("sheet-head",
    group("stack", heading(2, draft.title), text(draft.summary)),
    status(review.publishable ? "可以签发" : "待处理", review.publishable),
  );
  const metrics = stats([
    ["草案版次", draft.version],
    ["核对引用", review.rows.length],
    ["有效目的地", review.summary.destinations],
    ["签发阻断", review.blockers.length],
  ]);
  const main = group("column",
    lead,
    metrics,
    panel("签发审查",
      text(scopeLabel(draft.scope)),
      issuesTable(review.blockers, "必需引用均已通过"),
      group("controls", publish),
      articleEditor(ui, draft),
    ),
    panel("草案引用", citations, folded("新增引用", citationForm(ui, draft))),
    editionPane(ui, draft),
  );
  return group("split", list, main);
}
