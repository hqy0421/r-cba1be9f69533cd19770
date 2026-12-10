import { caption, choice, identifier, integer, list, record, uniqueRows, oneOfRows, InputError } from "./fields.js";

export const CHANNELS = Object.freeze(["help", "packet", "shelf"]);
export const READERS = Object.freeze(["public", "staff"]);
export const AREAS = Object.freeze(["manual", "service", "office"]);
export const STATES = Object.freeze(["active", "paused", "retired"]);

function options(values, field, allowed) {
  const items = list(values, field, allowed.length);
  if (items.length === 0) {
    throw new InputError(field, "至少选择一项");
  }
  const result = items.map(item => choice(item, field, allowed));
  if (new Set(result).size !== result.length) {
    throw new InputError(field, "范围重复");
  }
  return result;
}

function sectionRow(raw) {
  record(raw, "章节");
  return {
    id: identifier(raw.id, "章节标识"),
    title: caption(raw.title, "章节名称"),
    units: integer(raw.units, "章节占用", 1, 99),
  };
}

export function routeRow(raw) {
  record(raw, "路由");
  return {
    id: identifier(raw.id, "路由标识"),
    title: caption(raw.title, "页面名称"),
    area: choice(raw.area, "所在分区", AREAS),
    state: choice(raw.state, "使用状态", STATES),
    readers: options(raw.readers, "允许读者", READERS),
    channels: options(raw.channels, "允许用途", CHANNELS),
    units: integer(raw.units, "整页占用", 1, 99),
    sections: uniqueRows(list(raw.sections, "章节", 50).map(sectionRow), "章节"),
  };
}

function nameRow(raw) {
  record(raw, "名称凭据");
  return {
    id: identifier(raw.id, "凭据编号"),
    term: identifier(raw.term, "历史名称"),
    route: identifier(raw.route, "对应页面"),
    ledger: identifier(raw.ledger, "来源分册"),
    note: caption(raw.note, "登记说明"),
  };
}

export function readCatalog(raw) {
  record(raw, "登记册");
  const routes = uniqueRows(list(raw.routes, "页面").map(routeRow), "页面");
  const names = uniqueRows(list(raw.names, "名称凭据").map(nameRow), "凭据");
  const knownRoutes = new Set(routes.map(route => route.id));
  for (const entry of names) {
    if (!knownRoutes.has(entry.route)) {
      throw new InputError("名称凭据 " + entry.id, "对应页面未登记");
    }
  }
  return {
    revision: integer(raw.revision, "登记册版本", 1, 1000000),
    routes,
    names,
  };
}

export class Catalog {
  constructor(raw) {
    this.data = readCatalog(raw);
    this.routes = new Map(this.data.routes.map(route => [route.id, route]));
    this.names = new Map();
    for (const entry of this.data.names) {
      const group = this.names.get(entry.term) ?? [];
      group.push(entry);
      this.names.set(entry.term, group);
    }
  }

  get(id) {
    return this.routes.get(id) ?? null;
  }

  evidence(term) {
    return this.names.get(term) ?? [];
  }

  counters() {
    const counts = { active: 0, paused: 0, retired: 0, contested: 0 };
    for (const route of this.routes.values()) {
      counts[route.state] += 1;
    }
    for (const group of this.names.values()) {
      if (new Set(group.map(entry => entry.route)).size > 1) {
        counts.contested += 1;
      }
    }
    return counts;
  }

  search(query = "", area = "", state = "") {
    const term = query.trim().toLowerCase();
    return this.data.routes.filter(route => {
      if (area && route.area !== area) return false;
      if (state && route.state !== state) return false;
      if (!term) return true;
      const words = [route.id, route.title, ...route.sections.map(part => part.title)];
      const aliases = this.data.names.filter(entry => entry.route === route.id);
      words.push(...aliases.map(entry => entry.term));
      return words.some(word => word.toLowerCase().includes(term));
    });
  }
}

export function setRouteState(raw, id, state) {
  const catalog = readCatalog(raw);
  const route = oneOfRows(catalog.routes, id, "页面");
  const next = choice(state, "使用状态", STATES);
  if (route.state === next) return catalog;
  if (route.state === "retired") {
    throw new InputError("页面状态", "退役记录保留为历史证据，不能重新启用");
  }
  route.state = next;
  catalog.revision += 1;
  return readCatalog(catalog);
}
