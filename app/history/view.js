import { ledgerIndex } from "./ledger.js";
import { openReceipt, reviewBookmark } from "./shelf.js";
import { destinationId, linkLabel } from "../registry/links.js";
import { scopeLabel } from "../policy/scope.js";
import { decisionText } from "../policy/decision.js";
import {
  button, choiceList, element, folded, group, heading, labeled, panel, select,
  stats, status, table, text, token,
} from "../desk/elements.js";
import { candidateTable, decisionBadge, labelOf } from "../desk/forms.js";

function ledgerFilter(ui, ledger) {
  const groups = ledgerIndex(ledger);
  const options = [
    { value: "", label: "全部分册" },
    ...groups.map(item => ({
      value: item.id,
      label: item.id + " · 已接纳 " + item.accepted + "/" + item.total,
    })),
  ];
  const control = select(options, ui.filters.ledger);
  control.addEventListener("change", () => {
    ui.filters.ledger = control.value;
    ui.render();
  });
  return labeled("来源分册", control);
}

function bookmarkNotes(review) {
  return table(
    ["凭据", "分册", "对应页面", "登记说明"],
    review.evidence.map(entry => [
      token(entry.id),
      entry.ledger,
      token(entry.route),
      entry.note,
    ]),
    review.bookmark.link.kind === "route" ? "书签直接引用页面" : "未找到该名称的凭据",
  );
}

function openedPage(ui, id) {
  const result = ui.opening;
  if (!result || result.receipt.bookmark !== id) return null;
  if (!result.opened) {
    return panel("打开结果", status(decisionText(result.decision), false));
  }
  const page = result.page;
  return panel("已打开的登记页",
    group("spread", heading(4, page.title), token(page.id)),
    text(labelOf(page.area) + " · " + (page.section ? "定位到 " + page.section : "整页")),
    table(
      ["章节", "登记标识", "资料占用"],
      page.contents.map(item => [item.title, token(item.id), item.units]),
      "页面没有分节",
    ),
  );
}

function receiptPane(ui, receipt) {
  if (!receipt) return panel("读者书架", text("接纳后将在此生成认领记录。", "empty"));
  const check = openReceipt(ui.session.catalog, receipt);
  const open = () => ui.run(() => {
    const result = ui.session.open(receipt.bookmark);
    ui.opening = result;
    return result;
  });
  return panel("读者书架",
    group("spread",
      token(destinationId(receipt.destination)),
      status(check.opened ? "当前可打开" : "当前受限", check.opened),
    ),
    text("认领 " + receipt.serial + " · 登记册 " + receipt.revision + " · " + scopeLabel(receipt.scope)),
    text("原始引用 " + linkLabel(receipt.request), "muted"),
    group("controls", button("打开已接纳书签", open, { id: "open-bookmark" })),
  );
}

export function historyView(ui) {
  const { state, catalog } = ui.session;
  const ledger = state.history;
  const visible = ledger.bookmarks.filter(row => !ui.filters.ledger || row.ledger === ui.filters.ledger);
  const bookmark = ui.selected("bookmark", visible);
  const records = visible.map(row => ({
    id: row.id,
    title: row.label,
    note: row.ledger + " · 第 " + row.generation + " 期",
  }));
  const nav = group("column",
    ledgerFilter(ui, ledger),
    choiceList(records, bookmark?.id, id => ui.choose("bookmark", id)),
  );
  if (!bookmark) return panel("历史书签", nav, text("该分册没有书签。"));
  const review = reviewBookmark(catalog, bookmark);
  const receipt = ledger.receipts.find(item => item.bookmark === bookmark.id);
  const accept = button("接纳到书架", () => ui.run(() => ui.session.accept(bookmark.id)), {
    primary: true,
    id: "accept-bookmark",
  });
  return group("split", nav, group("column",
    group("sheet-head",
      group("stack", heading(2, bookmark.label), text(linkLabel(bookmark.link))),
      decisionBadge(review.decision),
    ),
    stats([
      ["发行期", bookmark.generation],
      ["候选落点", review.candidates.length],
      ["名称凭据", review.evidence.length],
      ["认领号", receipt?.serial ?? "—"],
    ]),
    panel("接纳核对",
      text(scopeLabel(bookmark.scope)),
      text(decisionText(review.decision)),
      group("controls", accept),
      folded("查看候选目的地", candidateTable(review)),
      folded("查看名称凭据", bookmarkNotes(review)),
    ),
    receiptPane(ui, receipt),
    openedPage(ui, bookmark.id),
  ));
}
