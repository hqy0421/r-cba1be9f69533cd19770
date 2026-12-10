import { readLink } from "../registry/links.js";
import { readScope } from "../policy/scope.js";
import {
  caption, identifier, integer, list, record, uniqueRows, InputError,
} from "../registry/fields.js";

export function readBookmark(raw) {
  record(raw, "旧簿书签");
  return {
    id: identifier(raw.id, "书签编号"),
    ledger: identifier(raw.ledger, "来源分册"),
    generation: integer(raw.generation, "发行期", 1, 9999),
    label: caption(raw.label, "书签文字"),
    link: readLink(raw.link),
    scope: readScope(raw.scope),
  };
}

export function readReceipt(raw) {
  record(raw, "认领记录");
  const destination = readLink(raw.destination);
  if (destination.kind !== "route") {
    throw new InputError("认领记录", "已认领书签需要确定的本站页面");
  }
  return {
    bookmark: identifier(raw.bookmark, "已认领书签"),
    serial: integer(raw.serial, "认领号", 1, 1000000),
    ledger: identifier(raw.ledger, "来源分册"),
    generation: integer(raw.generation, "发行期", 1, 9999),
    label: caption(raw.label, "认领文字"),
    request: readLink(raw.request),
    destination,
    scope: readScope(raw.scope),
    revision: integer(raw.revision, "认领登记册", 1, 1000000),
    evidence: list(raw.evidence, "所据凭证", 500).map(id => identifier(id, "凭证标识")),
  };
}

export function readLedger(raw) {
  record(raw, "历史书架");
  const bookmarks = uniqueRows(list(raw.bookmarks, "书签").map(readBookmark), "书签");
  const receipts = list(raw.receipts, "认领记录").map(readReceipt);
  uniqueRows(receipts, "认领号", "serial");
  uniqueRows(receipts, "已认领书签", "bookmark");
  const known = new Set(bookmarks.map(entry => entry.id));
  for (const receipt of receipts) {
    if (!known.has(receipt.bookmark)) {
      throw new InputError("认领记录", "找不到原书签 " + receipt.bookmark);
    }
  }
  return { bookmarks, receipts };
}

export function ledgerIndex(ledger) {
  const groups = new Map();
  const accepted = new Map(ledger.receipts.map(item => [item.bookmark, item]));
  for (const bookmark of ledger.bookmarks) {
    let group = groups.get(bookmark.ledger);
    if (!group) {
      group = {
        id: bookmark.ledger,
        total: 0,
        accepted: 0,
        oldest: bookmark.generation,
        newest: bookmark.generation,
      };
      groups.set(bookmark.ledger, group);
    }
    group.total += 1;
    if (accepted.has(bookmark.id)) group.accepted += 1;
    group.oldest = Math.min(group.oldest, bookmark.generation);
    group.newest = Math.max(group.newest, bookmark.generation);
  }
  return [...groups.values()].sort((a, b) => a.id.localeCompare(b.id));
}
