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

function targetFor(route, section) {
  return {
    link: directLink(route.id, section?.id ?? null),
    route,
    section,
    title: section ? route.title + " / " + section.title : route.title,
    units: section?.units ?? route.units,
  };
}

function declaredTargets(route, sectionId) {
  if (!route.succession) return [];
  if (sectionId) {
    const entry = route.succession.sections.find(row => row.section === sectionId);
    return entry?.to ?? [];
  }
  return route.succession.page.map(id => ({ route: id, section: null }));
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
    succession: null,
  };
  if (candidates.length === 0) {
    return { ...base, status: "unknown", target: null };
  }
  if (candidates.length !== 1) {
    return { ...base, status: "ambiguous", target: null };
  }
  const route = catalog.get(candidates[0]);
  if (route.state === "retired") {
    const declared = declaredTargets(route, link.section);
    if (declared.length) {
      const succession = {
        from: route.id,
        section: link.section,
        declared: declared.map(target => destinationId({ key: target.route, section: target.section })),
      };
      if (declared.length !== 1) {
        return { ...base, status: "succession-ambiguous", target: null, succession };
      }
      const target = declared[0];
      const section = target.section
        ? catalog.get(target.route).sections.find(entry => entry.id === target.section)
        : null;
      return { ...base, status: "resolved", target: targetFor(catalog.get(target.route), section), succession };
    }
  }
  const section = link.section
    ? route.sections.find(entry => entry.id === link.section)
    : null;
  if (link.section && !section) {
    return { ...base, status: "section-missing", target: null };
  }
  return { ...base, status: "resolved", target: targetFor(route, section) };
}
