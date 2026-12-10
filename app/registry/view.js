import { STATES } from "./catalog.js";
import { directLink } from "./links.js";
import { contextFor } from "../policy/scope.js";
import { inspectLink, decisionText, reasonLabel } from "../policy/decision.js";
import { nameConcordance, routeUsage } from "../policy/investigation.js";
import { planRouteTransition, transitionMessage } from "./transition.js";
import {
  button, choiceList, element, folded, group, heading, input, labeled, panel, select,
  stats, status, submitForm, table, text, token,
} from "../desk/elements.js";
import {
  decisionBadge, labelOf, linkEditor, optionsFor, routeFilters, tryContext,
} from "../desk/forms.js";

function buildUseTable(usage) {
  const rows = [];
  for (const item of usage.drafts) {
    rows.push(["草案", item.title, item.count + " 条 · 必需 " + item.required,
      status(item.allowed ? "可签发" : "暂缓签发", item.allowed)]);
  }
  for (const item of usage.released) {
    rows.push(["正式版", item.title, "签发 " + item.issue + " · " + item.count + " 条", "已保存"]);
  }
  for (const item of usage.plans) {
    rows.push(["编排单", item.title, "占用 " + item.used,
      status(item.allowed ? "可封包" : "暂缓封包", item.allowed)]);
  }
  for (const item of usage.bookmarks) {
    rows.push(["旧簿", item.title, item.id, status(item.allowed ? "可认领" : "暂缓认领", item.allowed)]);
  }
  for (const item of usage.receipts) {
    rows.push(["书架", item.title, item.id, status(item.allowed ? "可打开" : "暂缓打开", item.allowed)]);
  }
  return table(["使用方", "记录", "依赖", "当前结果"], rows, "没有依赖此页面的业务记录");
}

function inspectForm(ui, route) {
  const result = ui.inspectResult;
  const previous = result?.route === route.id ? result : null;
  const link = linkEditor(previous?.request ?? directLink(route.id), ui.session.catalog);
  const context = tryContext(previous?.context ?? {
    reader: "public",
    areas: [route.area],
    channel: "help",
  }, value => value);
  const check = () => ui.act(() => {
    const request = link.read();
    const scope = context.perform();
    const decision = inspectLink(ui.session.catalog, request, contextFor(scope.channel, scope));
    ui.inspectResult = { route: route.id, request, context: scope, decision };
  });
  let outcome = null;
  if (previous) {
    const { decision } = previous;
    const details = decision.allowed
      ? [["目的地", decision.title], ["资料占用", decision.units]]
      : decision.reasons.map(reason => [reason, reasonLabel(reason)]);
    if (decision.succession) {
      const origin = decision.succession.from + (decision.succession.section ? "#" + decision.succession.section : "");
      details.push(["承接来源", origin]);
      if (decision.succession.declared.length > 1) {
        details.push(["声明的承接去处", decision.succession.declared.join("、")]);
      }
    }
    outcome = group("column",
      group("spread", text(decisionText(decision)), decisionBadge(decision)),
      table(["核对项", "结果"], details, "暂无结果"),
      text("候选页面 " + (decision.candidates.join("、") || "无"), "muted"),
    );
  }
  const form = submitForm("核对用途", [...link.fields, ...context.fields], check);
  return folded("按用途核对本站引用", form, outcome ?? element("div"));
}

function namesPane(ui, route) {
  const terms = new Set();
  const catalog = ui.session.catalog;
  for (const witness of catalog.data.names) {
    if (witness.route === route.id) terms.add(witness.term);
  }
  const content = element("div", "column");
  for (const term of terms) {
    const result = nameConcordance(catalog, term);
    const rows = result.destinations.map(item => [
      group("stack", element("strong", "", item.title), token(item.route)),
      labelOf(item.state),
      item.ledgers.join("、"),
      group("stack", ...item.notes.map(note => text(note.id + " · " + note.text))),
    ]);
    content.append(folded(
      term + " · " + result.witnesses + " 份凭据 · " + (result.contested ? "有歧义" : "唯一落点"),
      table(["目的页面", "状态", "分册", "凭据"], rows, "没有凭据"),
    ));
  }
  if (!terms.size) content.append(text("这个页面没有历史名称凭据。", "empty"));
  return panel("历史名称", content);
}

function successionPane(ui, route) {
  const { catalog } = ui.session;
  const succession = route.succession;
  const content = element("div", "column");
  const targetRow = target => {
    const page = catalog.get(target.route);
    const section = target.section
      ? page?.sections.find(part => part.id === target.section)
      : null;
    const title = section ? page.title + " / " + section.title : page?.title ?? target.route;
    return [
      group("stack", element("strong", "", title), token(target.route + (target.section ? "#" + target.section : ""))),
      page ? labelOf(page.state) : "未登记",
    ];
  };
  if (succession?.page.length) {
    content.append(folded(
      "整页承接 · " + succession.page.length + " 处",
      table(["承接页面", "当前状态"], succession.page.map(id => targetRow({ route: id, section: null })), "没有整页承接"),
    ));
  }
  for (const entry of succession?.sections ?? []) {
    const origin = route.sections.find(part => part.id === entry.section);
    content.append(folded(
      "章节承接 · " + (origin?.title ?? entry.section) + " · " + entry.to.length + " 处",
      table(["承接去处", "当前状态"], entry.to.map(targetRow), "没有承接去处"),
    ));
  }
  if (!content.children.length) {
    content.append(text("这个页面没有登记承接关系。", "empty"));
  }
  return panel("承接登记", content);
}

function routeStateForm(ui, route) {
  if (route.state === "retired") {
    return text("退役页面保留只读登记。", "muted");
  }
  const next = select(optionsFor(STATES), route.state);
  const reason = input("", { maxLength: 240, required: true });
  const preview = element("div", "column");
  const check = button("预览变更影响", () => {
    try {
      const report = planRouteTransition(ui.session.state, route.id, next.value);
      const message = transitionMessage(report);
      const rows = report.impacts.map(row => [
        row.name,
        row.title,
        status(row.before ? "可办理" : "暂缓", row.before),
        status(row.after ? "可办理" : "暂缓", row.after),
        row.beforeUsed === null ? "—" : row.beforeUsed + " → " + row.afterUsed,
      ]);
      preview.replaceChildren(
        text(labelOf(report.before) + " → " + labelOf(report.after) + " · " + message),
        table(["业务", "记录", "当前", "变更后", "占用"], rows, "没有改变的下游决定"),
        text("还有 " + report.stable + " 项引用的审查结果保持一致。", "muted"),
      );
    } catch (error) {
      preview.replaceChildren(status(error.message, false));
    }
  });
  next.addEventListener("change", () => preview.replaceChildren());
  function save() {
    ui.run(() => ui.session.changeRoute(route.id, next.value, reason.value));
  }
  return folded("变更页面状态", submitForm("保存状态", [
    labeled("使用状态", next),
    labeled("变更说明", reason),
    group("controls", check),
    preview,
  ], save));
}

function descriptor(ui, route) {
  const { catalog, state } = ui.session;
  const usage = routeUsage(state, catalog, route.id);
  const sections = table(
    ["章节", "登记标识", "资料占用"],
    route.sections.map(section => [section.title, token(section.id), section.units]),
    "这个页面按整页登记",
  );
  const scope = table(["维度", "登记范围"], [
    ["页面分区", labelOf(route.area)],
    ["读者", route.readers.map(labelOf).join("、")],
    ["用途", route.channels.map(labelOf).join("、")],
    ["整页占用", route.units],
  ], "");
  return group("column",
    group("sheet-head",
      group("stack", heading(2, route.title), token(route.id)),
      status(labelOf(route.state), route.state === "active"),
    ),
    panel("用途和章节", scope, sections, routeStateForm(ui, route), inspectForm(ui, route)),
    panel("使用影响", buildUseTable(usage)),
    successionPane(ui, route),
    namesPane(ui, route),
  );
}

export function catalogView(ui) {
  const { catalog } = ui.session;
  const filters = ui.filters.catalog;
  const listed = catalog.search(filters.query, filters.area, filters.state);
  const route = ui.selected("route", listed);
  const records = listed.map(item => ({
    id: item.id,
    title: item.title,
    note: labelOf(item.area) + " · " + labelOf(item.state),
  }));
  const counts = catalog.counters();
  const filter = routeFilters(filters.query, filters.area, filters.state, values => {
    ui.filters.catalog = values;
    ui.render();
  });
  const main = route ? descriptor(ui, route) : panel("登记项", text("没有符合筛选条件的页面。"));
  return group("column",
    stats([
      ["登记册版本", catalog.data.revision],
      ["可用页面", counts.active],
      ["暂停 / 退役", counts.paused + " / " + counts.retired],
      ["同名异义", counts.contested],
    ]),
    panel("登记册筛选", filter),
    group("split", choiceList(records, route?.id, id => ui.choose("route", id)), main),
  );
}
