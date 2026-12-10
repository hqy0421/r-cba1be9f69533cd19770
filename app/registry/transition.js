import { Catalog, setRouteState } from "./catalog.js";
import { routeUsage } from "../policy/investigation.js";
import { oneOfRows } from "./fields.js";

const FLOW = [
  ["drafts", "草案签发"],
  ["plans", "资料封包"],
  ["bookmarks", "旧簿接纳"],
  ["receipts", "书架复开"],
];

export function planRouteTransition(state, routeId, next) {
  const current = new Catalog(state.catalog);
  const previous = oneOfRows(current.data.routes, routeId, "页面");
  const following = new Catalog(setRouteState(state.catalog, routeId, next));
  const existing = routeUsage(state, current, routeId);
  const proposed = routeUsage(state, following, routeId);
  const impacts = [];
  for (const [field, name] of FLOW) {
    const before = new Map(existing[field].map(row => [row.id, row]));
    for (const row of proposed[field]) {
      const old = before.get(row.id);
      if (!old || old.allowed === row.allowed) continue;
      impacts.push({
        flow: field,
        name,
        id: row.id,
        title: row.title,
        before: old.allowed,
        after: row.allowed,
        beforeUsed: old.used ?? null,
        afterUsed: row.used ?? null,
      });
    }
  }
  return {
    route: routeId,
    before: previous.state,
    after: following.get(routeId).state,
    revision: current.data.revision,
    nextRevision: following.data.revision,
    impacts,
    held: impacts.filter(row => !row.after).length,
    available: impacts.filter(row => row.after).length,
    stable: FLOW.reduce((sum, [key]) => sum + proposed[key].length, 0) - impacts.length,
  };
}

export function transitionMessage(report) {
  if (report.revision === report.nextRevision) return "使用状态未变化";
  if (!report.impacts.length) return "没有操作会改变审查结果";
  return "改为暂缓 " + report.held + " 项，恢复可办理 " + report.available + " 项";
}
