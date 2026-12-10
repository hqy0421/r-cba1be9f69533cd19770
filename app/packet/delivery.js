import { latestEdition, readIssue } from "../help/publication.js";
import { inspectLink, summarizeDecisions } from "../policy/decision.js";
import { contextFor, readScope } from "../policy/scope.js";
import { caption, identifier, integer, list, nextSerial, record, InputError } from "../registry/fields.js";
import { allocateDestinations, readAllocations } from "./allocation.js";
import { readPlan } from "./plan.js";

export function reviewPacket(catalog, raw, editions) {
  const plan = readPlan(raw);
  const context = contextFor("packet", plan.scope);
  const blockers = [];
  const omitted = [];
  const rows = [];
  const sources = [];
  for (const article of plan.articles) {
    const edition = latestEdition(editions, article);
    if (!edition) {
      blockers.push({ id: article, label: article, reasons: ["unpublished"] });
      continue;
    }
    sources.push({ article, issue: edition.issue, title: edition.title });
    if (context.reader === "public" && edition.scope.reader === "staff") {
      blockers.push({ id: article, label: edition.title, reasons: ["reader-denied"] });
      continue;
    }
    for (const entry of edition.entries) {
      const decision = inspectLink(catalog, entry.destination, context);
      rows.push({ article, issue: edition.issue, entry, decision });
      if (!decision.allowed) {
        const issue = {
          id: entry.id,
          label: edition.title + " / " + entry.label,
          reasons: decision.reasons,
        };
        (entry.required ? blockers : omitted).push(issue);
      }
    }
  }
  const allocation = allocateDestinations(rows, plan.budget);
  if (!allocation.items.length) {
    blockers.push({ id: plan.id, label: plan.title, reasons: ["no-content"] });
  }
  if (allocation.excess) {
    blockers.push({ id: plan.id, label: plan.title, reasons: ["over-budget"] });
  }
  return {
    sealable: blockers.length === 0,
    sources,
    blockers,
    omitted,
    rows,
    allocation,
    revision: catalog.data.revision,
    summary: summarizeDecisions(rows.map(row => row.decision)),
  };
}

export function readShipment(raw) {
  record(raw, "交付单");
  const items = readAllocations(raw.items);
  const used = items.reduce((sum, item) => sum + item.units, 0);
  const budget = integer(raw.budget, "封包额度", 1, 999);
  if (!items.length || used !== raw.used || used > budget) {
    throw new InputError("交付单", "占用明细与封包额度不符");
  }
  return {
    serial: integer(raw.serial, "交付号", 1, 1000000),
    plan: identifier(raw.plan, "编排编号"),
    title: caption(raw.title, "封包标题"),
    version: integer(raw.version, "编排版次", 1, 1000000),
    revision: integer(raw.revision, "封包登记册", 1, 1000000),
    scope: readScope(raw.scope),
    budget,
    used,
    items,
    omitted: list(raw.omitted, "省略引用", 6400).map(readIssue),
  };
}

export function sealPacket(catalog, raw, editions, shipments) {
  const plan = readPlan(raw);
  const review = reviewPacket(catalog, plan, editions);
  if (!review.sealable) {
    return { ok: false, review, shipment: null };
  }
  const shipment = readShipment({
    serial: nextSerial(shipments, "serial"),
    plan: plan.id,
    title: plan.title,
    version: plan.version,
    revision: review.revision,
    scope: plan.scope,
    budget: plan.budget,
    used: review.allocation.used,
    items: review.allocation.items,
    omitted: review.omitted,
  });
  return { ok: true, review, shipment };
}

export function shipmentManifest(raw) {
  const shipment = readShipment(raw);
  return {
    format: "local-reference-packet-v1",
    delivery: shipment.serial,
    title: shipment.title,
    audience: shipment.scope.reader,
    catalogRevision: shipment.revision,
    units: shipment.used,
    documents: shipment.items.map(item => ({
      page: item.destination.key,
      section: item.destination.section,
      title: item.title,
      sources: item.origins.map(origin => ({
        article: origin.article,
        edition: origin.issue,
        citation: origin.citation,
      })),
    })),
  };
}
