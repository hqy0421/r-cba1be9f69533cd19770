import { destinationId } from "../registry/links.js";
import { latestEdition, reviewArticle } from "../help/publication.js";
import { reviewPacket } from "../packet/delivery.js";
import { reviewBookmark, openReceipt } from "../history/shelf.js";

function mentions(decision, routeId) {
  if (decision.request.kind === "route" && decision.request.key === routeId) return true;
  if (decision.destination?.key === routeId) return true;
  return decision.candidates.includes(routeId);
}

export function routeUsage(state, catalog, routeId) {
  const drafts = [];
  const released = [];
  const plans = [];
  const bookmarks = [];
  const receipts = [];
  for (const article of state.articles) {
    const review = reviewArticle(catalog, article);
    const matched = review.rows.filter(row => mentions(row.decision, routeId));
    if (matched.length) {
      drafts.push({
        id: article.id,
        title: article.title,
        allowed: review.publishable,
        count: matched.length,
        required: matched.filter(row => row.citation.required).length,
      });
    }
    const edition = latestEdition(state.editions, article.id);
    const pinned = edition?.entries.filter(row => row.destination.key === routeId) ?? [];
    if (pinned.length) {
      released.push({ article: article.id, issue: edition.issue, title: edition.title, count: pinned.length });
    }
  }
  for (const plan of state.plans) {
    const review = reviewPacket(catalog, plan, state.editions);
    const rows = review.rows.filter(row => mentions(row.decision, routeId));
    if (rows.length) {
      plans.push({
        id: plan.id,
        title: plan.title,
        allowed: review.sealable,
        count: rows.length,
        used: review.allocation.used,
      });
    }
  }
  for (const bookmark of state.history.bookmarks) {
    const review = reviewBookmark(catalog, bookmark);
    if (mentions(review.decision, routeId)) {
      bookmarks.push({ id: bookmark.id, title: bookmark.label, allowed: review.decision.allowed });
    }
  }
  for (const receipt of state.history.receipts) {
    if (receipt.destination.key !== routeId) continue;
    const opening = openReceipt(catalog, receipt);
    receipts.push({ id: receipt.bookmark, title: receipt.label, allowed: opening.opened });
  }
  return { drafts, released, plans, bookmarks, receipts };
}

export function nameConcordance(catalog, term) {
  const witnesses = catalog.evidence(term);
  const byRoute = new Map();
  for (const witness of witnesses) {
    let record = byRoute.get(witness.route);
    if (!record) {
      const route = catalog.get(witness.route);
      record = {
        route: route.id,
        title: route.title,
        state: route.state,
        ledgers: new Set(),
        notes: [],
      };
      byRoute.set(route.id, record);
    }
    record.ledgers.add(witness.ledger);
    record.notes.push({ id: witness.id, text: witness.note });
  }
  return {
    term,
    witnesses: witnesses.length,
    contested: byRoute.size > 1,
    destinations: [...byRoute.values()].map(entry => ({
      ...entry,
      ledgers: [...entry.ledgers].sort(),
    })),
  };
}

export function editionChanges(before, after) {
  const previous = new Map((before?.entries ?? []).map(entry => [entry.id, entry]));
  const changes = [];
  for (const entry of after.entries) {
    const old = previous.get(entry.id);
    previous.delete(entry.id);
    const now = destinationId(entry.destination);
    if (!old) {
      changes.push({ id: entry.id, label: entry.label, kind: "新增", from: "", to: now });
      continue;
    }
    const from = destinationId(old.destination);
    if (from !== now) {
      changes.push({ id: entry.id, label: entry.label, kind: "改指", from, to: now });
    } else if (old.required !== entry.required) {
      changes.push({
        id: entry.id,
        label: entry.label,
        kind: "必需性",
        from: old.required ? "必需" : "可省",
        to: entry.required ? "必需" : "可省",
      });
    } else if (old.label !== entry.label) {
      changes.push({ id: entry.id, label: entry.label, kind: "改名", from: old.label, to: entry.label });
    }
  }
  for (const entry of previous.values()) {
    changes.push({ id: entry.id, label: entry.label, kind: "移除", from: destinationId(entry.destination), to: "" });
  }
  return changes;
}

export function deliveryChanges(before, after) {
  const oldItems = new Map((before?.items ?? []).map(item => [item.key, item]));
  const rows = [];
  for (const item of after.items) {
    const previous = oldItems.get(item.key);
    oldItems.delete(item.key);
    const oldCount = previous?.origins.length ?? 0;
    const delta = item.units - (previous?.units ?? 0);
    rows.push({
      key: item.key,
      title: item.title,
      kind: previous ? "沿用" : "新增",
      units: item.units,
      delta,
      originDelta: item.origins.length - oldCount,
    });
  }
  for (const item of oldItems.values()) {
    rows.push({
      key: item.key,
      title: item.title,
      kind: "撤出",
      units: 0,
      delta: -item.units,
      originDelta: -item.origins.length,
    });
  }
  return rows;
}
