import { readBookmark, readReceipt } from "./ledger.js";
import { contextFor } from "../policy/scope.js";
import { inspectLink } from "../policy/decision.js";
import { nextSerial } from "../registry/fields.js";

export function reviewBookmark(catalog, raw) {
  const bookmark = readBookmark(raw);
  const context = contextFor("shelf", bookmark.scope);
  const decision = inspectLink(catalog, bookmark.link, context);
  return {
    bookmark,
    decision,
    evidence: decision.evidence.map(id => catalog.data.names.find(row => row.id === id)),
    candidates: decision.candidates.map(id => catalog.get(id)),
  };
}

export function admitBookmark(catalog, raw, receipts) {
  const review = reviewBookmark(catalog, raw);
  const bookmark = review.bookmark;
  if (!review.decision.allowed) {
    return { ok: false, review, receipt: null };
  }
  const previous = receipts.find(row => row.bookmark === bookmark.id);
  if (previous) {
    return { ok: true, review, receipt: previous, reused: true };
  }
  const receipt = readReceipt({
    bookmark: bookmark.id,
    serial: nextSerial(receipts, "serial"),
    ledger: bookmark.ledger,
    generation: bookmark.generation,
    label: bookmark.label,
    request: bookmark.link,
    destination: review.decision.destination,
    scope: bookmark.scope,
    revision: review.decision.revision,
    evidence: review.decision.evidence,
  });
  return { ok: true, review, receipt, reused: false };
}

export function openReceipt(catalog, raw) {
  const receipt = readReceipt(raw);
  const context = contextFor("shelf", receipt.scope);
  const decision = inspectLink(catalog, receipt.destination, context);
  if (!decision.allowed) {
    return { opened: false, receipt, decision, page: null };
  }
  const route = catalog.get(decision.destination.key);
  const selected = decision.destination.section;
  const sections = selected
    ? route.sections.filter(section => section.id === selected)
    : route.sections;
  return {
    opened: true,
    receipt,
    decision,
    page: {
      id: route.id,
      title: route.title,
      area: route.area,
      section: selected,
      contents: sections.map(section => ({
        id: section.id,
        title: section.title,
        units: section.units,
      })),
    },
  };
}
