import { readWorkspace, parseWorkspace } from "./workspace.js";
import { Catalog, setRouteState } from "../registry/catalog.js";
import { caption, nextSerial, oneOfRows, InputError } from "../registry/fields.js";
import { editArticle, upsertCitation, removeCitation, shiftCitation } from "../help/article.js";
import { issueArticle, issueDescription } from "../help/publication.js";
import { changePlan, positionArticle } from "../packet/plan.js";
import { sealPacket } from "../packet/delivery.js";
import { readCurrentDelivery } from "../packet/revalidation.js";
import { admitBookmark, openReceipt } from "../history/shelf.js";
import { decisionText } from "../policy/decision.js";

export const STORAGE_KEY = "redirect-budget.desk.v1";

function appendEvent(state, kind, object, action, ok, detail) {
  const event = {
    serial: nextSerial(state.events, "serial"),
    kind,
    object,
    action,
    ok,
    detail: detail.slice(0, 600),
  };
  state.events = [...state.events.slice(-249), event];
  return event;
}

function blockedText(review) {
  return review.blockers.map(issueDescription).join("；");
}

export class DeskSession {
  constructor(initial, storage = null) {
    this.storage = storage;
    this.stored = storage?.getItem(STORAGE_KEY) ?? null;
    this.state = this.stored === null ? readWorkspace(initial) : parseWorkspace(this.stored);
    this.catalog = new Catalog(this.state.catalog);
  }

  commit(raw) {
    const next = readWorkspace(raw);
    next.sequence = this.state.sequence + 1;
    const encoded = JSON.stringify(next);
    if (encoded.length > 4000000) {
      throw new InputError("工作副本", "请先归档，当前内容超过本地容量");
    }
    if (this.storage) {
      if ((this.storage.getItem(STORAGE_KEY) ?? null) !== this.stored) {
        throw new InputError("工作副本", "另一窗口已经保存，请重新载入后再操作");
      }
      this.storage.setItem(STORAGE_KEY, encoded);
      this.stored = encoded;
    }
    this.state = next;
    this.catalog = new Catalog(next.catalog);
  }

  restore(text) {
    const state = parseWorkspace(text);
    this.commit(state);
  }

  transaction(kind, object, action, apply) {
    const state = structuredClone(this.state);
    const result = apply(state);
    const event = appendEvent(state, kind, object, action, result.ok, result.detail);
    this.commit(state);
    return { ...result, event };
  }

  updateDraft(id, action, transform) {
    return this.transaction("article", id, action, state => {
      const draft = oneOfRows(state.articles, id, "文章");
      const next = transform(draft);
      state.articles[state.articles.indexOf(draft)] = next;
      return { ok: true, detail: next.title + " · 草案 " + next.version };
    });
  }

  reviseArticle(id, changes) {
    return this.updateDraft(id, "编辑草案", draft => editArticle(draft, changes));
  }

  saveCitation(id, citation) {
    return this.updateDraft(id, "保存引用", draft => upsertCitation(draft, citation));
  }

  dropCitation(id, citation) {
    return this.updateDraft(id, "移除引用", draft => removeCitation(draft, citation));
  }

  moveCitation(id, citation, step) {
    return this.updateDraft(id, "调整引用顺序", draft => shiftCitation(draft, citation, step));
  }

  publish(id) {
    return this.transaction("article", id, "签发", state => {
      const draft = oneOfRows(state.articles, id, "文章");
      const result = issueArticle(this.catalog, draft, state.editions);
      if (!result.ok) return { ...result, detail: blockedText(result.review) };
      if (!result.reused) state.editions.push(result.edition);
      return { ...result, detail: draft.title + " · 签发号 " + result.edition.issue };
    });
  }

  updatePlan(id, action, transform) {
    return this.transaction("packet", id, action, state => {
      const plan = oneOfRows(state.plans, id, "资料包");
      const next = transform(plan);
      state.plans[state.plans.indexOf(plan)] = next;
      return { ok: true, detail: next.title + " · 编排 " + next.version };
    });
  }

  revisePlan(id, changes) {
    return this.updatePlan(id, "保存编排", plan => changePlan(plan, changes));
  }

  moveArticle(id, article, step) {
    return this.updatePlan(id, "调整编排顺序", plan => positionArticle(plan, article, step));
  }

  seal(id) {
    return this.transaction("packet", id, "封包", state => {
      const plan = oneOfRows(state.plans, id, "编排单");
      const result = sealPacket(this.catalog, plan, state.editions, state.shipments);
      if (!result.ok) return { ...result, detail: blockedText(result.review) };
      state.shipments.push(result.shipment);
      return { ...result, detail: plan.title + " · 交付号 " + result.shipment.serial };
    });
  }

  reissueDelivery(id) {
    return this.transaction("packet", id, "再次投放复审", state => {
      oneOfRows(state.plans, id, "编排单");
      return readCurrentDelivery(state, this.catalog, id);
    });
  }

  accept(id) {
    return this.transaction("history", id, "接纳书签", state => {
      const bookmark = oneOfRows(state.history.bookmarks, id, "书签");
      const result = admitBookmark(this.catalog, bookmark, state.history.receipts);
      if (result.ok && !result.reused) state.history.receipts.push(result.receipt);
      const detail = result.ok
        ? bookmark.label + " · 认领号 " + result.receipt.serial
        : decisionText(result.review.decision);
      return { ...result, detail };
    });
  }

  open(id) {
    return this.transaction("history", id, "打开书签", state => {
      const receipt = state.history.receipts.find(row => row.bookmark === id);
      if (!receipt) throw new InputError("书签", "需要先完成接纳");
      const result = openReceipt(this.catalog, receipt);
      return { ...result, ok: result.opened, detail: decisionText(result.decision) };
    });
  }

  changeRoute(id, status, note) {
    return this.transaction("catalog", id, "变更使用状态", state => {
      const reason = caption(note, "变更说明", 240);
      state.catalog = setRouteState(state.catalog, id, status);
      return { ok: true, detail: reason + " · " + status };
    });
  }
}
