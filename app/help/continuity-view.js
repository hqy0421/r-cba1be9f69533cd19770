import { continuityQueue } from "./continuity.js";
import { reasonLabel } from "../policy/decision.js";
import { element, folded, group, heading, panel, stats, status, table, text, token } from "../desk/elements.js";

function impactDetails(result) {
  const detail = (lines, action) => lines.map(row => [
    row.label,
    token(row.pinned),
    action,
    row.reasons.map(reasonLabel).join("、") || "当前仍可用",
  ]);
  const impacts = table(
    ["签发引用", "签发目的地", "当前影响", "原因"],
    [...detail(result.blocked, "必需引用受限"), ...detail(result.omitted, "可省引用受限")],
    "现有正式引用可以继续使用",
  );
  const names = table(
    ["引用文字", "签发目的地", "原始引用当前含义"],
    result.shifted.map(row => [
      row.label,
      token(row.pinned),
      row.candidate ? token(row.candidate) : row.requestReasons.map(reasonLabel).join("、"),
    ]),
    "原始引用仍指向相同目的地",
  );
  return folded(
    result.title + " · 签发 " + result.issue,
    text("签发时登记册 " + result.revision + "，当前登记册 " + result.currentRevision, "muted"),
    impacts,
    folded("原始引用现在的含义", names),
  );
}

function categoryContent(rows) {
  const list = element("div", "column");
  for (const row of rows) {
    list.append(impactDetails(row));
  }
  if (!rows.length) list.append(text("本组没有正式版本。", "empty"));
  return list;
}

export function continuityView(ui) {
  const groups = continuityQueue(ui.session.state, ui.session.catalog);
  const items = [
    ["必需引用受限或无可用目的地", "blocked", false],
    ["有可省引用受限", "partial", false],
    ["正式引用当前可用", "clear", true],
  ];
  const checks = items.map(([label, key, ok]) => panel(
    label,
    status(groups[key].length + " 个正式版本", ok || groups[key].length === 0),
    categoryContent(groups[key]),
  ));
  return group("column",
    group("sheet-head", group("stack",
      heading(2, "正式版复查"),
      text("按当前登记册检查每篇文章的最新正式版，保留签发时的引用和去向。"),
    )),
    stats([
      ["需优先复查", groups.blocked.length],
      ["可省引用变化", groups.partial.length],
      ["当前可用", groups.clear.length],
      ["名称含义发生变化", Object.values(groups).flat().filter(row => row.shifted.length).length],
    ]),
    ...checks,
  );
}
