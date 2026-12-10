import { resolveLink, destinationId } from "../registry/links.js";
import { scopeReasons } from "./scope.js";

const REASONS = Object.freeze({
  unknown: "找不到已登记的目的地",
  ambiguous: "同一名称指向不同页面",
  "section-missing": "页面没有登记这一章节",
  "succession-ambiguous": "退役页面声明了多个承接去处",
  retired: "目的页面已经退役",
  paused: "目的页面暂停使用",
  "outside-area": "超出本次允许的页面分区",
  "reader-denied": "页面没有开放给这类读者",
  "channel-denied": "页面没有开放给本次用途",
  "no-content": "没有可供读者使用的目的地",
  "over-budget": "目的地占用超过资料包额度",
  "unpublished": "所选文章还没有正式版",
});

export function reasonLabel(code) {
  return REASONS[code] ?? code;
}

export function inspectLink(catalog, link, context) {
  const resolution = resolveLink(catalog, link);
  const reasons = resolution.target
    ? scopeReasons(resolution.target.route, context)
    : [resolution.status];
  const allowed = reasons.length === 0;
  return {
    allowed,
    reasons,
    request: resolution.link,
    revision: resolution.revision,
    candidates: resolution.candidates,
    evidence: resolution.evidence,
    succession: resolution.succession,
    destination: allowed ? resolution.target.link : null,
    title: resolution.target?.title ?? "",
    units: allowed ? resolution.target.units : 0,
  };
}

export function summarizeDecisions(items) {
  const reasons = new Map();
  const destinations = new Set();
  let blocked = 0;
  for (const item of items) {
    if (item.allowed) {
      destinations.add(destinationId(item.destination));
      continue;
    }
    blocked += 1;
    for (const code of item.reasons) {
      reasons.set(code, (reasons.get(code) ?? 0) + 1);
    }
  }
  return {
    examined: items.length,
    allowed: items.length - blocked,
    blocked,
    destinations: destinations.size,
    reasons: [...reasons].map(([code, count]) => ({ code, count })),
  };
}

export function decisionText(decision) {
  if (decision.allowed) {
    return "可接纳 · " + decision.title;
  }
  return decision.reasons.map(reasonLabel).join("；");
}
