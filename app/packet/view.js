import { reviewPacket, shipmentManifest } from "./delivery.js";
import { latestEdition } from "../help/publication.js";
import { scopeLabel } from "../policy/scope.js";
import { deliveryChanges } from "../policy/investigation.js";
import {
  button, checkbox, choiceList, downloadJson, element, folded, group, heading, input,
  labeled, panel, stats, status, submitForm, table, text, token,
} from "../desk/elements.js";
import { issuesTable, scopeEditor } from "../desk/forms.js";

function planEditor(ui, plan) {
  const title = input(plan.title, { maxLength: 140, required: true });
  const budget = input(plan.budget, { type: "number", min: 1, max: 999, required: true });
  const scope = scopeEditor(plan.scope);
  const picks = ui.session.state.articles.map(article =>
    checkbox(article.title, plan.articles.includes(article.id), article.id));
  const articles = element("fieldset", "checks");
  articles.append(element("legend", "", "参与编排的文章"), ...picks.map(item => item.label));
  function save() {
    ui.run(() => {
      const selected = picks.filter(item => item.node.checked).map(item => item.node.value);
      const retained = plan.articles.filter(id => selected.includes(id));
      const appended = selected.filter(id => !retained.includes(id));
      return ui.session.revisePlan(plan.id, {
        title: title.value,
        budget: Number(budget.value),
        scope: scope.read(),
        articles: [...retained, ...appended],
      });
    });
  }
  return folded("编辑编排单", submitForm("保存编排", [
    labeled("资料包名称", title),
    labeled("可用额度", budget),
    ...scope.fields,
    articles,
  ], save));
}

function articleOrder(ui, plan) {
  const { state } = ui.session;
  const rows = plan.articles.map((id, index) => {
    const article = state.articles.find(row => row.id === id);
    const edition = latestEdition(state.editions, id);
    const move = step => ui.run(() => ui.session.moveArticle(plan.id, id, step));
    return [
      article.title,
      edition ? "签发 " + edition.issue : status("未签发", false),
      group("controls",
        button("提前", () => move(-1), { disabled: index === 0 }),
        button("推后", () => move(1), { disabled: index === plan.articles.length - 1 }),
      ),
    ];
  });
  return table(["文章", "当前来源", "编排顺序"], rows, "编排单未选择文章");
}

function allocationRows(items) {
  return table(
    ["封装目的地", "占用", "引用来源"],
    items.map(item => [
      group("stack", element("strong", "", item.title), token(item.key)),
      item.units,
      group("stack", ...item.origins.map(origin =>
        element("span", "", origin.label + " · " + origin.article + " / " + origin.issue))),
    ]),
    "没有可封装的目的地",
  );
}

function shipmentsPane(ui, plan) {
  const shipments = ui.session.state.shipments
    .filter(row => row.plan === plan.id)
    .sort((a, b) => b.serial - a.serial);
  const items = element("div", "stack");
  for (const [index, shipment] of shipments.entries()) {
    const changes = deliveryChanges(shipments[index + 1], shipment);
    const compare = table(
      ["目的地", "使用情况", "占用变化", "引用数变化"],
      changes.map(row => [token(row.key), row.kind, row.delta, row.originDelta]),
      "没有占用变动",
    );
    function download() {
      downloadJson(plan.id + "-" + shipment.serial + ".json", shipmentManifest(shipment));
    }
    items.append(folded(
      "交付 " + shipment.serial + " · " + shipment.title,
      text("封包时登记册 " + shipment.revision + " · " + scopeLabel(shipment.scope)),
      allocationRows(shipment.items),
      folded("与上一次交付比较", compare),
      button("下载这次交付的清单", download, { description: "封包时保存的历史清单" }),
    ));
  }
  if (!shipments.length) items.append(text("尚未形成交付单。", "empty"));
  return panel("已封资料", items);
}

export function packetView(ui) {
  const { state, catalog } = ui.session;
  const plan = ui.selected("plan", state.plans);
  const records = state.plans.map(item => ({
    id: item.id,
    title: item.title,
    note: item.articles.length + " 篇文章 · 额度 " + item.budget,
  }));
  const list = choiceList(records, plan?.id, id => ui.choose("plan", id));
  if (!plan) return panel("资料编排", list);
  const review = reviewPacket(catalog, plan, state.editions);
  const allocation = review.allocation;
  const seal = button("封装资料包", () => ui.run(() => ui.session.seal(plan.id)), {
    primary: true,
    id: "seal-packet",
  });
  const head = group("sheet-head",
    group("stack", heading(2, plan.title), text(scopeLabel(plan.scope))),
    status(review.sealable ? "可封包" : "暂缓封包", review.sealable),
  );
  const summary = stats([
    ["可用额度", allocation.budget],
    ["实际占用", allocation.used],
    ["引用数", allocation.references],
    ["超额", allocation.excess],
  ]);
  return group("split", list, group("column",
    head,
    summary,
    panel("封包审查",
      issuesTable(review.blockers, "范围和占用均可交付"),
      group("controls", seal),
      folded("可省引用处理", issuesTable(review.omitted, "没有省略的投放引用")),
    ),
    panel("编排来源", articleOrder(ui, plan), planEditor(ui, plan)),
    panel("目的地占用", allocationRows(allocation.items)),
    shipmentsPane(ui, plan),
  ));
}
