import { choice, identifier, record } from "./fields.js";

export function readLink(raw) {
  record(raw, "本站引用");
  return {
    kind: choice(raw.kind, "引用种类", ["route", "name"]),
    key: identifier(raw.key, "目的标识"),
    section: raw.section === null || raw.section === undefined || raw.section === ""
      ? null
      : identifier(raw.section, "章节标识"),
  };
}

export function destinationId(link) {
  const part = link.section ? "#" + link.section : "";
  return link.key + part;
}

export function linkLabel(link) {
  const kind = link.kind === "name" ? "旧称" : "页面";
  return kind + " · " + destinationId(link);
}

export function directLink(route, section = null) {
  return readLink({ kind: "route", key: route, section });
}

export function resolveLink(catalog, raw) {
  const link = readLink(raw);
  const evidence = link.kind === "name" ? catalog.evidence(link.key) : [];
  const candidates = link.kind === "name"
    ? [...new Set(evidence.map(entry => entry.route))]
    : catalog.get(link.key) ? [link.key] : [];
  const base = {
    link,
    candidates,
    evidence: evidence.map(entry => entry.id),
    revision: catalog.data.revision,
  };
  if (candidates.length === 0) {
    return { ...base, status: "unknown", target: null };
  }
  if (candidates.length !== 1) {
    return { ...base, status: "ambiguous", target: null };
  }
  const route = catalog.get(candidates[0]);
  const section = link.section
    ? route.sections.find(entry => entry.id === link.section)
    : null;
  if (link.section && !section) {
    return { ...base, status: "section-missing", target: null };
  }
  const target = {
    link: directLink(route.id, section?.id ?? null),
    route,
    section,
    title: section ? route.title + " / " + section.title : route.title,
    units: section?.units ?? route.units,
  };
  return { ...base, status: "resolved", target };
}
