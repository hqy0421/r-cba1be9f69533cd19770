import { AREAS, CHANNELS, READERS, STATES } from "../registry/catalog.js";
import { readScope } from "../policy/scope.js";
import { readLink } from "../registry/links.js";
import {
  checkbox, element, group, input, labeled, select, table, token, status,
} from "./elements.js";
import { reasonLabel } from "../policy/decision.js";

const LABELS = Object.freeze({
  manual: "手册",
  service: "服务",
  office: "内务",
  help: "帮助中心",
  packet: "资料包",
  shelf: "历史书架",
  public: "公开读者",
  staff: "内部读者",
  active: "可用",
  paused: "暂停",
  retired: "退役",
  route: "本站页面",
  name: "历史名称",
});

export function labelOf(value) {
  return LABELS[value] ?? value;
}

export function optionsFor(values) {
  return values.map(value => ({ value, label: labelOf(value) }));
}

export function scopeEditor(scope) {
  const reader = select(optionsFor(READERS), scope.reader);
  const areas = AREAS.map(area => checkbox(labelOf(area), scope.areas.includes(area), area));
  const fieldset = element("fieldset", "checks");
  fieldset.append(element("legend", "", "允许的页面分区"), ...areas.map(item => item.label));
  const fields = [labeled("目标读者", reader), fieldset];
  const read = () => readScope({
    reader: reader.value,
    areas: areas.filter(item => item.node.checked).map(item => item.node.value),
  });
  return { fields, read };
}

export function linkEditor(raw, catalog) {
  const kind = select(optionsFor(["route", "name"]), raw.kind);
  const key = input(raw.key, { maxLength: 48, required: true });
  const section = input(raw.section, { maxLength: 48, placeholder: "整页可留空" });
  const suggestion = select([{ label: "选择登记项…", value: "" }], "", "登记项");
  function updateOptions() {
    const options = kind.value === "name"
      ? [...catalog.names.keys()].map(term => ({ value: term, label: term }))
      : catalog.data.routes.map(route => ({ value: route.id, label: route.title + " · " + route.id }));
    suggestion.replaceChildren(element("option", "", "选择登记项…"));
    suggestion.firstChild.value = "";
    for (const option of options) {
      const node = element("option", "", option.label);
      node.value = option.value;
      suggestion.append(node);
    }
  }
  kind.addEventListener("change", updateOptions);
  suggestion.addEventListener("change", () => {
    if (suggestion.value) key.value = suggestion.value;
  });
  updateOptions();
  return {
    fields: [
      group("fields-row", labeled("引用种类", kind), labeled("登记项", suggestion)),
      group("fields-row", labeled("目的标识", key), labeled("章节标识", section)),
    ],
    read: () => readLink({ kind: kind.value, key: key.value, section: section.value }),
  };
}

export function decisionBadge(decision) {
  return status(decision.allowed ? "接纳" : decision.reasons.map(reasonLabel).join("，"), decision.allowed);
}

export function candidateTable(review) {
  return table(
    ["候选页面", "分区", "状态", "开放读者", "允许用途"],
    review.candidates.map(route => [
      group("stack", element("strong", "", route.title), token(route.id)),
      labelOf(route.area),
      status(labelOf(route.state), route.state === "active"),
      route.readers.map(labelOf).join(" / "),
      route.channels.map(labelOf).join(" / "),
    ]),
    "没有对应的登记页面",
  );
}

export function issuesTable(issues, empty) {
  return table(
    ["来源", "标识", "核对意见"],
    issues.map(issue => [issue.label, token(issue.id), issue.reasons.map(reasonLabel).join("，")]),
    empty,
  );
}

export function routeFilters(query, areaValue, stateValue, update) {
  const search = input(query, { type: "search", placeholder: "名称、章节或旧称" });
  const areas = [{ value: "", label: "所有分区" }, ...optionsFor(AREAS)];
  const states = [{ value: "", label: "所有状态" }, ...optionsFor(STATES)];
  const area = select(areas, areaValue);
  const state = select(states, stateValue);
  const form = element("form", "filter");
  const apply = element("button", "secondary", "筛选");
  apply.type = "submit";
  form.append(labeled("搜索登记册", search), labeled("分区", area), labeled("状态", state), apply);
  form.addEventListener("submit", event => {
    event.preventDefault();
    update({ query: search.value, area: area.value, state: state.value });
  });
  return form;
}

export function tryContext(initial, action) {
  const channel = select(optionsFor(CHANNELS), initial.channel);
  const scope = scopeEditor(initial);
  return {
    fields: [labeled("业务用途", channel), ...scope.fields],
    perform: () => action({ ...scope.read(), channel: channel.value }),
  };
}
