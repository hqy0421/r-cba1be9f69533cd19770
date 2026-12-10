import { inspectLink } from "../policy/decision.js";
import { contextFor } from "../policy/scope.js";
import { latestEdition } from "../help/publication.js";
import { destinationId } from "../registry/links.js";
import { readShipment } from "./delivery.js";

function compareOrigin(state, origin, item, context) {
  const original = state.editions.find(edition => edition.issue === origin.issue);
  const latest = latestEdition(state.editions, origin.article);
  const originalEntry = original?.entries.find(row => row.id === origin.citation);
  if (!originalEntry) {
    return { ...origin, status: "untraceable", latest: latest?.issue ?? null };
  }
  if (!latest) {
    return { ...origin, status: "unpublished", latest: null };
  }
  if (context.reader === "public" && latest.scope.reader === "staff") {
    return { ...origin, status: "reader-denied", latest: latest.issue };
  }
  const newest = latest.entries.find(row => row.id === origin.citation);
  if (!newest) {
    return { ...origin, status: "withdrawn", latest: latest.issue };
  }
  const result = destinationId(newest.destination);
  if (result !== item.key) {
    return {
      ...origin,
      status: "changed",
      latest: latest.issue,
      currentKey: result,
    };
  }
  return {
    ...origin,
    status: latest.issue === origin.issue ? "original" : "retained",
    latest: latest.issue,
    currentKey: result,
  };
}

export function reviewStoredDelivery(state, catalog, raw) {
  const shipment = readShipment(raw);
  const context = contextFor("packet", shipment.scope);
  const items = [];
  let currentUsed = 0;
  let lostItems = 0;
  let lostOrigins = 0;
  let changedCosts = 0;
  for (const item of shipment.items) {
    const decision = inspectLink(catalog, item.destination, context);
    const origins = item.origins.map(origin => compareOrigin(state, origin, item, context));
    const continuing = origins.filter(origin => ["original", "retained"].includes(origin.status));
    const available = decision.allowed && continuing.length > 0;
    lostOrigins += origins.length - continuing.length;
    if (!available) {
      lostItems += 1;
    } else {
      currentUsed += decision.units;
      if (decision.units !== item.units) changedCosts += 1;
    }
    items.push({
      key: item.key,
      title: item.title,
      status: available ? "continuing" : "held",
      decision,
      originalUnits: item.units,
      currentUnits: available ? decision.units : 0,
      origins,
    });
  }
  const excess = Math.max(0, currentUsed - shipment.budget);
  return {
    shipment,
    items,
    currentUsed,
    excess,
    lostItems,
    lostOrigins,
    changedCosts,
    currentRevision: catalog.data.revision,
    eligible: !lostItems && !lostOrigins && !excess,
  };
}

export function activeDeliveries(state) {
  const byPlan = new Map();
  for (const shipment of state.shipments) {
    const previous = byPlan.get(shipment.plan);
    if (!previous || previous.serial < shipment.serial) {
      byPlan.set(shipment.plan, shipment);
    }
  }
  return [...byPlan.values()];
}

export function deliveryQueue(state, catalog) {
  const queue = activeDeliveries(state).map(shipment => reviewStoredDelivery(state, catalog, shipment));
  queue.sort((left, right) => {
    if (left.eligible !== right.eligible) return left.eligible ? 1 : -1;
    if (left.lostItems !== right.lostItems) return right.lostItems - left.lostItems;
    if (left.excess !== right.excess) return right.excess - left.excess;
    return right.shipment.serial - left.shipment.serial;
  });
  return {
    queue,
    eligible: queue.filter(item => item.eligible).length,
    held: queue.filter(item => !item.eligible).length,
    referencesChanged: queue.reduce((sum, item) => sum + item.lostOrigins, 0),
    costsChanged: queue.reduce((sum, item) => sum + item.changedCosts, 0),
  };
}

export function readCurrentDelivery(state, catalog, planId) {
  const shipment = activeDeliveries(state).find(record => record.plan === planId);
  if (!shipment) return { ok: false, detail: "编排单尚未封包", report: null };
  const report = reviewStoredDelivery(state, catalog, shipment);
  if (!report.eligible) {
    const warnings = [];
    if (report.lostItems) warnings.push(report.lostItems + " 个投放目的地失效");
    if (report.lostOrigins) warnings.push(report.lostOrigins + " 条正式引用已经变更");
    if (report.excess) warnings.push("当期占用超额 " + report.excess);
    return { ok: false, detail: warnings.join("；"), report };
  }
  return {
    ok: true,
    detail: "交付 " + shipment.serial + " 当期复审通过",
    report,
  };
}
