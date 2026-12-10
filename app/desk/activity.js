import { element, group, heading, labeled, panel, select, stats, status, table, text, token } from "./elements.js";
import { workspaceCounts } from "./workspace.js";

const SUBJECTS = Object.freeze({
  article: "帮助文章",
  packet: "资料包",
  history: "旧簿认领",
  catalog: "登记册",
});

export function auditSummary(events) {
  const totals = new Map();
  let blocked = 0;
  for (const event of events) {
    const group = totals.get(event.kind) ?? { passed: 0, held: 0, latest: 0 };
    group.latest = Math.max(group.latest, event.serial);
    if (event.ok) {
      group.passed += 1;
    } else {
      group.held += 1;
      blocked += 1;
    }
    totals.set(event.kind, group);
  }
  return { totals, blocked };
}

function eventFilters(ui) {
  const subjects = Object.entries(SUBJECTS).map(([value, label]) => ({ value, label }));
  const kind = select([{ value: "", label: "所有业务" }, ...subjects], ui.filters.eventKind);
  const result = select([
    { value: "", label: "全部结果" },
    { value: "accepted", label: "只看完成" },
    { value: "held", label: "只看暂缓" },
  ], ui.filters.eventResult);
  function change() {
    ui.filters.eventKind = kind.value;
    ui.filters.eventResult = result.value;
    ui.render();
  }
  kind.addEventListener("change", change);
  result.addEventListener("change", change);
  return group("fields-row", labeled("业务类型", kind), labeled("处理结果", result));
}

export function auditView(ui) {
  const { state } = ui.session;
  const counts = workspaceCounts(state);
  const audit = auditSummary(state.events);
  const events = [...state.events].reverse().filter(event => {
    if (ui.filters.eventKind && event.kind !== ui.filters.eventKind) return false;
    if (ui.filters.eventResult === "accepted") return event.ok;
    if (ui.filters.eventResult === "held") return !event.ok;
    return true;
  });
  const records = events.map(event => [
    event.serial,
    SUBJECTS[event.kind],
    token(event.object),
    event.action,
    status(event.ok ? "完成" : "暂缓", event.ok),
    event.detail,
  ]);
  const bySubject = [...audit.totals].map(([kind, total]) => [
    SUBJECTS[kind], total.passed, total.held, total.latest,
  ]);
  return group("column",
    heading(2, "业务流水"),
    stats([
      ["流水记录", counts.events],
      ["暂缓操作", audit.blocked],
      ["签发记录", counts.editions],
      ["交付记录", counts.deliveries],
    ]),
    panel("近期记录",
      eventFilters(ui),
      table(["流水号", "业务", "对象", "动作", "结果", "说明"], records, "没有符合条件的流水"),
      text("本地副本保留最近 250 条处理记录。", "muted"),
    ),
    panel("业务分布", table(
      ["业务", "完成", "暂缓", "最近流水号"],
      bySubject,
      "本次副本还没有处理记录",
    )),
  );
}

function checkpoint(title, description, action) {
  const line = element("li", "checkpoint");
  line.append(group("stack", heading(3, title), text(description)), action);
  return line;
}

export function startView(ui) {
  const counts = workspaceCounts(ui.session.state);
  const options = [
    ["帮助文章", "核对草案引用、签发正式版本。", "help"],
    ["资料编排", "重新审核正式引用，按额度封装交付。", "packet"],
    ["历史书签", "核对旧簿凭据，把确定的目的地接纳到书架。", "history"],
  ];
  const list = element("ul", "checkpoints");
  for (const [title, description, view] of options) {
    const link = element("a", "secondary", "进入" + title);
    link.href = "#" + view;
    list.append(checkpoint(title, description, link));
  }
  const title = group("sheet-head",
    group("stack", heading(2, "审查概况"),
      text("使用当前登记册核对本站页面的读者、分区和用途。")),
  );
  return group("column", title, stats([
    ["已登记页面", counts.routes],
    ["已有正式版", counts.published],
    ["已交付资料", counts.deliveries],
    ["待认领旧簿", counts.waiting],
  ]), panel("业务入口", list));
}
