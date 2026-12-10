import { deliveryQueue } from "./revalidation.js";
import { shipmentManifest } from "./delivery.js";
import { reasonLabel } from "../policy/decision.js";
import {
  button, downloadJson, element, folded, group, heading, panel, stats, status, table, text, token,
} from "../desk/elements.js";

const ORIGIN_LABELS = {
  original: "原签发引用",
  retained: "新签发仍保留",
  changed: "现版引用去向改变",
  withdrawn: "现版已撤去此引用",
  unpublished: "没有现行正式版",
  "reader-denied": "现版读者范围受限",
  untraceable: "旧签发来源无法核实",
};

function originTable(rows) {
  return table(["来源", "封包签发号", "现行签发号", "当前含义"], rows.map(origin => [
    group("stack", element("strong", "", origin.label), token(origin.article + " / " + origin.citation)),
    origin.issue,
    origin.latest ?? "—",
    group("stack", text(ORIGIN_LABELS[origin.status]), origin.currentKey ? token(origin.currentKey) : null),
  ]), "没有签发来源");
}

function itemTable(report) {
  return table(["已交付目的地", "当期结果", "占用（原 / 今）", "来源复核"], report.items.map(item => {
    const description = item.decision.allowed
      ? item.status === "continuing" ? "本站页面仍可用于本包" : "无现行签发支持"
      : item.decision.reasons.map(reasonLabel).join("、");
    return [
      group("stack", text(item.title), token(item.key)),
      status(description, item.status === "continuing"),
      item.originalUnits + " / " + item.currentUnits,
      folded(item.origins.length + " 条正式引用", originTable(item.origins)),
    ];
  }), "没有交付目的地");
}

function reviewCard(ui, report) {
  const shipment = report.shipment;
  const card = group("column",
    group("spread", heading(3, shipment.title), status(report.eligible ? "可再次投放" : "需重新封包", report.eligible)),
    text("交付 " + shipment.serial + " · 封包登记册 " + shipment.revision +
      " · 当前登记册 " + report.currentRevision, "muted"),
    stats([
      ["原封包占用", shipment.used],
      ["当前占用", report.currentUsed],
      ["变化来源", report.lostOrigins],
      ["超额", report.excess],
    ]),
    itemTable(report),
  );
  const exportCurrent = button("复审并下载交付清单", () => ui.run(() => {
    const checked = ui.session.reissueDelivery(shipment.plan);
    if (checked.ok) {
      downloadJson(shipment.plan + "-" + checked.report.shipment.serial + "-current.json",
        shipmentManifest(checked.report.shipment));
    }
    return checked;
  }));
  card.append(group("controls", exportCurrent));
  return card;
}

export function revalidationView(ui) {
  const review = deliveryQueue(ui.session.state, ui.session.catalog);
  const cards = review.queue.map(item => panel("最近交付", reviewCard(ui, item)));
  if (!cards.length) {
    cards.push(panel("最近交付", text("先完成资料封包，再复审当期投放资格。", "empty")));
  }
  return group("column",
    group("sheet-head", group("stack",
      heading(2, "交付复审"),
      text("检查各编排单最近一次交付仍能否按当期正式来源和登记册再次投放。"),
    )),
    stats([
      ["可再次投放", review.eligible],
      ["需重新封包", review.held],
      ["变化来源数", review.referencesChanged],
      ["占用变化数", review.costsChanged],
    ]),
    ...cards,
  );
}
