import test from "node:test";
import assert from "node:assert/strict";
import initial from "../fixtures/workspace.json" with { type: "json" };
import { Catalog } from "../app/registry/catalog.js";
import { resolveLink } from "../app/registry/links.js";
import { contextFor } from "../app/policy/scope.js";
import { inspectLink } from "../app/policy/decision.js";
import { reviewArticle, latestEdition } from "../app/help/publication.js";
import { checkEditionContinuity } from "../app/help/continuity.js";
import { reviewPacket, shipmentManifest } from "../app/packet/delivery.js";
import { reviewStoredDelivery } from "../app/packet/revalidation.js";
import { reviewBookmark } from "../app/history/shelf.js";
import { receiptContinuity } from "../app/history/inspection.js";
import { DeskSession, STORAGE_KEY } from "../app/desk/session.js";
import { readWorkspace, parseWorkspace } from "../app/desk/workspace.js";
import { nameConcordance, routeUsage } from "../app/policy/investigation.js";
import { planRouteTransition } from "../app/registry/transition.js";

const session = () => new DeskSession(initial);
const link = (key, section = null, kind = "route") => ({ kind, key, section });
const scope = { reader: "public", areas: ["manual", "service"] };

test("fixture restores, and addresses are limited to structured local identifiers", () => {
  const snapshot = parseWorkspace(JSON.stringify(initial));
  assert.deepEqual(snapshot, readWorkspace(initial));
  const withMalformedId = structuredClone(initial);
  withMalformedId.articles[0].citations[0].link.key = "mixed Case";
  assert.throws(() => readWorkspace(withMalformedId), /目的标识/);
});

test("same meaning can have multiple citations of evidence", () => {
  const catalog = new Catalog(initial.catalog);
  const finding = resolveLink(catalog, link("start-here", "start", "name"));
  assert.deepEqual(finding.target.link, link("welcome", "start"));
  assert.equal(finding.evidence.length, 2);
  assert.equal(nameConcordance(catalog, "start-here").contested, false);
});

test("same name with distinct meanings is unresolved even if one route is unavailable", () => {
  const raw = structuredClone(initial.catalog);
  raw.routes.find(row => row.id === "delivery").state = "retired";
  const catalog = new Catalog(raw);
  const decision = inspectLink(catalog, link("get-copy", null, "name"), contextFor("shelf", scope));
  assert.deepEqual(decision.reasons, ["ambiguous"]);
  assert.deepEqual(decision.candidates, ["delivery", "paper-copy"]);
});

test("a missing subsection cannot match the whole page", () => {
  const catalog = new Catalog(initial.catalog);
  const decision = inspectLink(catalog, link("welcome", "further"), contextFor("help", scope));
  assert.equal(decision.destination, null);
  assert.deepEqual(decision.reasons, ["section-missing"]);
});

test("the audience, division and channel are checked separately", () => {
  const catalog = new Catalog(initial.catalog);
  const privatePage = inspectLink(catalog, link("staff-handbook"), contextFor("help", scope));
  const localNotice = inspectLink(catalog, link("notice-board"), contextFor("packet", scope));
  assert.deepEqual(privatePage.reasons, ["outside-area", "reader-denied"]);
  assert.deepEqual(localNotice.reasons, ["channel-denied"]);
});

test("sign-off pins the destination, coalesces identical requests and preserves a prior issue on failure", () => {
  const desk = session();
  const first = desk.publish("first-day");
  assert.deepEqual(first.edition.entries[0].destination, link("welcome", "start"));
  assert.equal(desk.publish("first-day").reused, true);
  desk.changeRoute("welcome", "paused", "经值班员复核暂停");
  const retry = desk.publish("first-day");
  assert.equal(retry.ok, false);
  assert.deepEqual(latestEdition(desk.state.editions, "first-day"), first.edition);
  const impact = checkEditionContinuity(desk.catalog, first.edition);
  assert.equal(impact.status, "blocked");
  assert.deepEqual(impact.blocked[0].reasons, ["paused"]);
});

test("an optional help reference can be omitted while a required retired reference prevents publication", () => {
  const desk = session();
  desk.changeRoute("notice-board", "paused", "暂停通知");
  const first = desk.publish("first-day");
  assert.equal(first.ok, true);
  assert.equal(first.edition.omitted[0].id, "notices");
  const retired = desk.state.articles.find(row => row.id === "archive-note");
  const review = reviewArticle(desk.catalog, retired);
  assert.equal(review.publishable, false);
  assert.equal(review.entries.length, 1);
  assert.deepEqual(review.blockers[0].reasons, ["retired"]);
});

test("a draft cannot substitute for a published article in packet compilation", () => {
  const desk = session();
  desk.publish("first-day");
  const result = desk.seal("starter-kit");
  assert.equal(result.ok, false);
  assert.equal(result.review.blockers[0].id, "front-desk");
  assert.equal(desk.state.shipments.length, 0);
});

test("shipping checks the packet scope, deduplicates sections and keeps distinct sources", () => {
  const desk = session();
  desk.publish("first-day");
  desk.publish("front-desk");
  const { shipment } = desk.seal("starter-kit");
  assert.equal(shipment.used, 6);
  assert.equal(shipment.items.length, 4);
  assert.equal(shipment.omitted[0].id, "notices");
  const document = shipmentManifest(shipment).documents.find(row =>
    row.page === "delivery" && row.section === "index");
  assert.equal(document.sources.length, 2);
  assert.equal(desk.state.shipments.length, 1);
  assert.doesNotThrow(() => parseWorkspace(JSON.stringify(desk.state)));
});

test("required packet sources and over-budget allocations independently hold delivery", () => {
  const desk = session();
  desk.publish("first-day");
  const overBudget = desk.seal("reader-kit");
  assert.deepEqual(overBudget.review.blockers.at(-1).reasons, ["over-budget"]);
  desk.changeRoute("welcome", "retired", "下架导览");
  const review = reviewPacket(desk.catalog, desk.state.plans[2], desk.state.editions);
  assert.equal(review.sealable, false);
  assert.deepEqual(review.blockers[0].reasons, ["retired"]);
  assert.equal(desk.state.shipments.length, 0);
});

test("packet publication restricts staff editions even when links are public", () => {
  const desk = session();
  desk.reviseArticle("first-day", { scope: { ...scope, reader: "staff" } });
  desk.publish("first-day");
  assert.deepEqual(desk.seal("reader-kit").review.blockers[0].reasons, ["reader-denied"]);
});

test("unclear history stays pending and repeats reuse the single receipt", () => {
  const desk = session();
  const counter = desk.state.history.bookmarks[1];
  assert.equal(reviewBookmark(desk.catalog, counter).decision.allowed, false);
  assert.equal(desk.accept(counter.id).ok, false);
  const accepted = desk.accept("begin-card");
  const duplicate = desk.accept("begin-card");
  assert.equal(accepted.receipt.serial, duplicate.receipt.serial);
  assert.equal(duplicate.reused, true);
  assert.equal(desk.state.history.receipts.length, 1);
});

test("opening is pinned to the admitted identity and checks current availability", () => {
  const desk = session();
  desk.accept("begin-card");
  assert.deepEqual(desk.open("begin-card").page.contents.map(part => part.id), ["start"]);
  desk.changeRoute("welcome", "paused", "复核导览");
  assert.equal(desk.open("begin-card").opened, false);
  assert.equal(desk.state.history.receipts[0].destination.key, "welcome");
  assert.equal(routeUsage(desk.state, desk.catalog, "welcome").receipts[0].allowed, false);
});

test("a failed restore leaves the active workspace and stored bytes intact", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const desk = new DeskSession(initial, storage);
  desk.publish("first-day");
  const saved = storage.getItem(STORAGE_KEY);
  assert.throws(() => desk.restore("{}"), /工作副本/);
  assert.equal(storage.getItem(STORAGE_KEY), saved);
  assert.deepEqual(desk.state, JSON.parse(saved));
});

test("saving a stale open workspace preserves the successful writer", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const first = new DeskSession(initial, storage);
  const second = new DeskSession(initial, storage);
  first.publish("first-day");
  assert.throws(() => second.publish("front-desk"), /另一窗口/);
  assert.equal(second.state.editions.length, 0);
  assert.equal(JSON.parse(values.get(STORAGE_KEY)).editions[0].article, "first-day");
});

test("restoring a tampered allocation without its issued citation is refused", () => {
  const desk = session();
  desk.publish("first-day");
  desk.publish("front-desk");
  desk.seal("starter-kit");
  const raw = structuredClone(desk.state);
  raw.shipments[0].items[0].origins[0].citation = "not-issued";
  assert.throws(() => readWorkspace(raw), /无法追溯/);
});

test("reissuing a delivery confirms current approval while keeping the historical manifest", () => {
  const desk = session();
  desk.publish("first-day");
  desk.publish("front-desk");
  const { shipment } = desk.seal("starter-kit");
  assert.equal(desk.reissueDelivery("starter-kit").ok, true);
  const original = shipmentManifest(shipment);
  desk.dropCitation("front-desk", "list");
  desk.publish("front-desk");
  const report = reviewStoredDelivery(desk.state, desk.catalog, shipment);
  assert.equal(report.lostOrigins, 1);
  assert.equal(report.lostItems, 0);
  assert.equal(desk.reissueDelivery("starter-kit").ok, false);
  assert.deepEqual(shipmentManifest(desk.state.shipments[0]), original);
});

test("a current name shift can be investigated without silently moving the shelf record", () => {
  const desk = session();
  const { receipt } = desk.accept("begin-card");
  const raw = structuredClone(desk.state.catalog);
  raw.names = raw.names.filter(entry => entry.term !== "start-here");
  raw.names.push({ id: "updated-start", term: "start-here", ledger: "handbook",
    route: "paper-copy", note: "目录新记法" });
  raw.routes.find(row => row.id === "paper-copy").sections.push({ id: "start", title: "开始", units: 2 });
  const inspection = receiptContinuity(new Catalog(raw), receipt);
  assert.equal(inspection.status, "name-changed");
  assert.equal(inspection.current, "paper-copy#start");
  assert.equal(inspection.opening.page.id, "welcome");
});

test("previewing a route state change computes downstream outcomes before committing", () => {
  const desk = session();
  desk.publish("first-day");
  desk.publish("front-desk");
  desk.accept("begin-card");
  const before = structuredClone(desk.state);
  const impact = planRouteTransition(desk.state, "welcome", "paused");
  assert.ok(impact.impacts.some(row => row.flow === "drafts" && row.id === "first-day" && !row.after));
  assert.ok(impact.impacts.some(row => row.flow === "plans" && row.beforeUsed === 6 && row.afterUsed === 3));
  assert.ok(impact.impacts.some(row => row.flow === "receipts" && row.id === "begin-card" && !row.after));
  assert.deepEqual(desk.state, before);
});
