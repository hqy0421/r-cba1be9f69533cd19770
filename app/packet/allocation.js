import { destinationId, readLink } from "../registry/links.js";
import {
  caption, identifier, integer, list, record, uniqueRows, InputError,
} from "../registry/fields.js";

export function readOrigin(raw) {
  record(raw, "资料来源");
  return {
    article: identifier(raw.article, "来源文章"),
    issue: integer(raw.issue, "来源签发号", 1, 1000000),
    citation: identifier(raw.citation, "来源引用编号"),
    label: caption(raw.label, "来源文字"),
  };
}

export function readAllocation(raw) {
  record(raw, "占用项");
  const destination = readLink(raw.destination);
  if (destination.kind !== "route") {
    throw new InputError("占用项", "只能按已确认目的地计量");
  }
  const origins = list(raw.origins, "资料来源", 6400).map(readOrigin);
  if (origins.length === 0) {
    throw new InputError("占用项", "需要可追溯的来源");
  }
  return {
    key: destinationId(destination),
    destination,
    title: caption(raw.title, "封装名称", 300),
    units: integer(raw.units, "占用量", 1, 99),
    origins,
  };
}

export function allocateDestinations(rows, budget) {
  const byDestination = new Map();
  for (const row of rows) {
    if (!row.decision.allowed) continue;
    const destination = row.decision.destination;
    const key = destinationId(destination);
    let item = byDestination.get(key);
    if (!item) {
      item = {
        key,
        destination,
        title: row.decision.title,
        units: row.decision.units,
        origins: [],
      };
      byDestination.set(key, item);
    }
    item.origins.push({
      article: row.article,
      issue: row.issue,
      citation: row.entry.id,
      label: row.entry.label,
    });
  }
  const items = [...byDestination.values()];
  const used = items.reduce((sum, item) => sum + item.units, 0);
  return {
    items,
    used,
    budget,
    available: Math.max(0, budget - used),
    excess: Math.max(0, used - budget),
    references: items.reduce((sum, item) => sum + item.origins.length, 0),
  };
}

export function readAllocations(raw) {
  const items = list(raw, "资料项目", 6400).map(readAllocation);
  return uniqueRows(items, "资料项目", "key");
}
