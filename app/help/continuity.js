import { contextFor } from "../policy/scope.js";
import { inspectLink } from "../policy/decision.js";
import { destinationId } from "../registry/links.js";
import { latestEdition } from "./publication.js";

export function checkEditionContinuity(catalog, edition) {
  const context = contextFor("help", edition.scope);
  const clear = [];
  const blocked = [];
  const omitted = [];
  const shifted = [];
  for (const entry of edition.entries) {
    const pinned = inspectLink(catalog, entry.destination, context);
    const request = inspectLink(catalog, entry.request, context);
    const row = {
      citation: entry.id,
      label: entry.label,
      pinned: destinationId(entry.destination),
      reasons: pinned.reasons,
      candidate: request.allowed ? destinationId(request.destination) : null,
      requestReasons: request.reasons,
    };
    if (!pinned.allowed) {
      (entry.required ? blocked : omitted).push(row);
    } else {
      clear.push(row);
    }
    if (row.candidate !== row.pinned) {
      shifted.push(row);
    }
  }
  return {
    article: edition.article,
    title: edition.title,
    issue: edition.issue,
    revision: edition.revision,
    currentRevision: catalog.data.revision,
    status: blocked.length || clear.length === 0 ? "blocked" : omitted.length ? "partial" : "clear",
    clear,
    blocked,
    omitted,
    shifted,
  };
}

export function continuityQueue(state, catalog) {
  const groups = { blocked: [], partial: [], clear: [] };
  for (const article of state.articles) {
    const edition = latestEdition(state.editions, article.id);
    if (edition) {
      const current = checkEditionContinuity(catalog, edition);
      groups[current.status].push(current);
    }
  }
  for (const values of Object.values(groups)) {
    values.sort((a, b) => b.shifted.length - a.shifted.length || b.issue - a.issue);
  }
  return groups;
}
