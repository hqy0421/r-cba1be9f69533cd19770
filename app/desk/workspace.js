import { readCatalog } from "../registry/catalog.js";
import { readArticle } from "../help/article.js";
import { readEdition } from "../help/publication.js";
import { readPlan } from "../packet/plan.js";
import { readShipment } from "../packet/delivery.js";
import { readLedger } from "../history/ledger.js";
import {
  caption, choice, flag, identifier, integer, list, record, uniqueRows, InputError,
} from "../registry/fields.js";

export const WORKSPACE_FORMAT = "redirect-budget-workspace-1";

function readEvent(raw) {
  record(raw, "业务流水");
  return {
    serial: integer(raw.serial, "流水号", 1, Number.MAX_SAFE_INTEGER),
    kind: choice(raw.kind, "业务类型", ["article", "packet", "history", "catalog"]),
    object: identifier(raw.object, "流水对象"),
    action: caption(raw.action, "流水动作"),
    ok: flag(raw.ok, "处理结果"),
    detail: caption(raw.detail, "业务说明", 600),
  };
}

function checkReferences(state) {
  const articles = new Set(state.articles.map(article => article.id));
  const plans = new Set(state.plans.map(plan => plan.id));
  const editions = new Map(state.editions.map(edition => [edition.issue, edition]));
  for (const edition of state.editions) {
    if (!articles.has(edition.article)) {
      throw new InputError("正式版", "缺少文章草案 " + edition.article);
    }
  }
  for (const plan of state.plans) {
    for (const article of plan.articles) {
      if (!articles.has(article)) {
        throw new InputError("资料编排", "找不到文章 " + article);
      }
    }
  }
  for (const shipment of state.shipments) {
    if (!plans.has(shipment.plan)) {
      throw new InputError("交付单", "缺少资料编排 " + shipment.plan);
    }
    for (const item of shipment.items) {
      for (const origin of item.origins) {
        const edition = editions.get(origin.issue);
        if (!edition || edition.article !== origin.article) {
          throw new InputError("交付单", "文章来源与签发号不一致");
        }
        const entry = edition.entries.find(row => row.id === origin.citation);
        if (!entry || entry.destination.key !== item.destination.key ||
            entry.destination.section !== item.destination.section) {
          throw new InputError("交付单", "占用项无法追溯至签发引用");
        }
      }
    }
  }
}

export function readWorkspace(raw) {
  record(raw, "工作副本");
  if (raw.format !== WORKSPACE_FORMAT) {
    throw new InputError("工作副本", "格式标识无法识别");
  }
  const state = {
    format: WORKSPACE_FORMAT,
    sequence: integer(raw.sequence, "工作序号", 0, Number.MAX_SAFE_INTEGER),
    catalog: readCatalog(raw.catalog),
    articles: uniqueRows(list(raw.articles, "文章", 200).map(readArticle), "文章"),
    editions: uniqueRows(list(raw.editions, "签发记录", 2000).map(readEdition), "签发号", "issue"),
    plans: uniqueRows(list(raw.plans, "编排单", 200).map(readPlan), "编排单"),
    shipments: uniqueRows(list(raw.shipments, "封包记录", 2000).map(readShipment), "交付号", "serial"),
    history: readLedger(raw.history),
    events: uniqueRows(list(raw.events, "业务流水", 250).map(readEvent), "流水号", "serial"),
  };
  checkReferences(state);
  return state;
}

export function parseWorkspace(text) {
  if (typeof text !== "string" || text.length > 4000000) {
    throw new InputError("工作副本", "输入过大或缺少文本");
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new InputError("工作副本", "JSON 文本无法读取");
  }
  return readWorkspace(raw);
}

export function workspaceCounts(state) {
  const published = new Set(state.editions.map(edition => edition.article));
  return {
    routes: state.catalog.routes.length,
    drafts: state.articles.length,
    published: published.size,
    editions: state.editions.length,
    deliveries: state.shipments.length,
    waiting: state.history.bookmarks.length - state.history.receipts.length,
    receipts: state.history.receipts.length,
    events: state.events.length,
  };
}
