import { destinationId } from "../registry/links.js";
import { contextFor } from "../policy/scope.js";
import { inspectLink } from "../policy/decision.js";
import { openReceipt } from "./shelf.js";

export function receiptContinuity(catalog, receipt) {
  const opening = openReceipt(catalog, receipt);
  const original = inspectLink(catalog, receipt.request, contextFor("shelf", receipt.scope));
  const pinned = destinationId(receipt.destination);
  const current = original.allowed ? destinationId(original.destination) : null;
  const proofRows = new Map(catalog.data.names.map(row => [row.id, row]));
  const proofs = [];
  for (const id of receipt.evidence) {
    const row = proofRows.get(id);
    let status = "missing";
    if (row) {
      status = row.route === receipt.destination.key ? "retained" : "changed";
    }
    proofs.push({ id, status, row: row ?? null });
  }
  let status = "current";
  if (!opening.opened) {
    status = "held";
  } else if (current !== pinned || proofs.some(proof => proof.status !== "retained")) {
    status = "name-changed";
  }
  return { receipt, opening, original, pinned, current, status, proofs };
}

export function shelfInspection(catalog, ledger) {
  const rows = ledger.receipts.map(receipt => receiptContinuity(catalog, receipt));
  const groups = new Map();
  for (const row of rows) {
    const id = row.receipt.ledger;
    let group = groups.get(id);
    if (!group) {
      group = { id, usable: 0, held: 0, changed: 0, rows: [] };
      groups.set(id, group);
    }
    group.rows.push(row);
    if (row.status === "held") group.held += 1;
    else if (row.status === "name-changed") group.changed += 1;
    else group.usable += 1;
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => Number(b.status === "held") - Number(a.status === "held") ||
      a.receipt.serial - b.receipt.serial);
  }
  return {
    groups: [...groups.values()].sort((a, b) => b.held - a.held || a.id.localeCompare(b.id)),
    held: rows.filter(row => row.status === "held").length,
    changed: rows.filter(row => row.status === "name-changed").length,
    usable: rows.filter(row => row.status === "current").length,
  };
}
