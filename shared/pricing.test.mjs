import assert from "node:assert/strict";
import test from "node:test";
import { published as siteLumen } from "../sites/lumenboard/js/published-catalog.js";
import { published as siteNorth } from "../sites/northline/js/published-catalog.js";
import { published as siteHarbor } from "../sites/harborlane/js/published-catalog.js";
import { formatCents, quotePlan, rankRecords } from "./pricing-calculator.js";
import { readCatalog, resetSeatPrices, setSeatPrice } from "./catalog-store.js";
import { SCHEMA_ID, extractRecords, toRecord, validatePricingRecord } from "./pricing-record.js";

const NOW = "2026-12-09T15:00:00.000Z";

const lumenboard = catalog("lumenboard", "Lumenboard", [
  plan("starter", "Starter", { min: 1, max: 10, base: 0, features: [], perSeat: 800 }),
  plan("team", "Team", { min: 1, max: null, base: 0, features: ["sso"], perSeat: 1800 }),
  plan("business", "Business", { min: 5, max: null, base: 4900, features: ["sso", "audit_log"], perSeat: 1400 }),
], []);

const northline = catalog("northline", "Northline", [
  plan("free", "Free", { min: 1, max: 3, base: 0, features: [], perSeat: 0, included: 3 }),
  plan("plus", "Plus", { min: 1, max: null, base: 0, features: [], perSeat: 1400, included: 3 }),
  plan("org", "Org", { min: 1, max: null, base: 2000, features: ["sso", "audit_log"], perSeat: 1100 }),
], [{ id: "sso", name: "SSO", billing: "per_seat", price_cents: 500 }]);

const harborlane = catalog("harborlane", "Harborlane", [
  plan("desk", "Desk", { min: 1, max: 8, base: 0, features: [], perSeat: 900 }),
  brackets("growth", "Growth", { min: 1, features: ["sso"], brackets: [
    { up_to: 10, per_seat_cents: 1600 },
    { up_to: null, per_seat_cents: 1200 },
  ] }),
  plan("scale", "Scale", { min: 10, max: null, base: 10000, features: ["sso", "audit_log", "scim"], perSeat: 900 }),
], [{ id: "sso", name: "SSO", billing: "flat", price_cents: 2500 }]);

function catalog(id, name, plans, addOns) {
  return {
    vendor: {
      id,
      name,
      page_url: `http://${id}.example/`,
      network_url: `http://${id}.example/${id}_pricing`,
    },
    plans,
    add_ons: addOns,
  };
}

function plan(id, name, spec) {
  return {
    id,
    name,
    min_seats: spec.min,
    max_seats: spec.max,
    base_price_cents: spec.base,
    features: spec.features,
    seat_pricing: {
      model: "per_seat",
      included_seats: spec.included || 0,
      per_seat_cents: spec.perSeat,
      brackets: null,
    },
  };
}

function brackets(id, name, spec) {
  return {
    id,
    name,
    min_seats: spec.min,
    max_seats: null,
    base_price_cents: 0,
    features: spec.features,
    seat_pricing: {
      model: "brackets",
      included_seats: 0,
      per_seat_cents: null,
      brackets: spec.brackets,
    },
  };
}

function record(published, options) {
  return toRecord(published, { retrievedAt: NOW, ...options });
}

function assertBalanced(quote) {
  const sum = quote.lines.reduce((total, line) => total + line.cents, 0);
  assert.equal(sum, quote.monthly_cents);
  assert.equal(quote.display, formatCents(quote.monthly_cents));
  for (const line of quote.lines) {
    assert.equal(line.display, formatCents(line.cents));
    assert.equal(line.citation.kind, "vendor_record");
    assert.ok(line.citation.field);
    assert.equal(line.citation.schema, SCHEMA_ID);
    assert.equal(line.citation.retrieved_at, NOW);
    assert.equal(typeof line.citation.unit_cents, "number");
  }
  assert.equal(quote.total_citation.kind, "calculator");
  assert.equal(quote.total_citation.cents, quote.monthly_cents);
}

test("formatCents uses integer cents", () => {
  assert.equal(formatCents(0), "$0.00");
  assert.equal(formatCents(15200), "$152.00");
  assert.equal(formatCents(5), "$0.05");
  assert.equal(formatCents(1100), "$11.00");
});

test("published records validate and reject drifted shapes", () => {
  for (const published of [lumenboard, northline, harborlane]) {
    assert.equal(validatePricingRecord(record(published)).ok, true);
  }
  const broken = record(lumenboard);
  broken.schema = "price-peer/pricing-record/v0";
  assert.equal(validatePricingRecord(broken).ok, false);
  const floated = record(lumenboard);
  floated.plans[1].seat_pricing.per_seat_cents = 18.5;
  assert.match(validatePricingRecord(floated).errors[0], /per_seat_cents/);
  const negative = record(northline);
  negative.add_ons[0].price_cents = -1;
  assert.match(validatePricingRecord(negative).errors[0], /price_cents/);
  const gap = record(harborlane);
  gap.plans[1].seat_pricing.brackets[0].up_to = 4;
  gap.plans[1].seat_pricing.brackets.push({ up_to: 3, per_seat_cents: 1 });
  assert.equal(validatePricingRecord(gap).ok, false);
});

test("per-seat math hits included seats, minimums, maximums and add-ons", () => {
  const north = record(northline);
  const three = quotePlan(north, "plus", 3, []);
  assert.equal(three.ok, true);
  assert.equal(three.monthly_cents, 0);
  assert.match(three.lines[0].formula, /0 billable seats × 1400 cents \(3 included\)/);
  const four = quotePlan(north, "plus", 4, ["sso"]);
  assert.equal(four.monthly_cents, 1 * 1400 + 4 * 500);
  assertBalanced(four);
  const twelve = quotePlan(north, "plus", 12, ["sso"]);
  assert.equal(twelve.monthly_cents, 9 * 1400 + 12 * 500);
  assert.equal(twelve.monthly_cents, 18600);
  const org = quotePlan(north, "org", 12, ["sso"]);
  assert.equal(org.monthly_cents, 2000 + 12 * 1100);
  assert.equal(org.monthly_cents, 15200);
  assert.equal(org.lines.some((line) => line.kind === "included_feature" && line.cents === 0), true);
  assert.equal(quotePlan(north, "free", 12, []).ok, false);
  assert.equal(quotePlan(north, "free", 3, []).ok, true);
  assert.equal(quotePlan(north, "free", 3, []).monthly_cents, 0);
  assert.match(quotePlan(north, "free", 4, []).reason, /at most 3/);
  const lumen = record(lumenboard);
  assert.match(quotePlan(lumen, "business", 4, ["sso"]).reason, /at least 5/);
  assert.equal(quotePlan(lumen, "business", 5, ["sso"]).monthly_cents, 4900 + 5 * 1400);
  assert.equal(quotePlan(lumen, "starter", 10, []).monthly_cents, 8000);
  assert.match(quotePlan(lumen, "starter", 11, []).reason, /at most 10/);
  assert.match(quotePlan(lumen, "starter", 8, ["sso"]).reason, /no published price for SSO/);
  assert.equal(quotePlan(lumen, "team", 12, ["sso"]).monthly_cents, 21600);
  assert.equal(quotePlan(lumen, "business", 12, ["sso"]).monthly_cents, 21700);
});

test("bracket math changes on the seat just inside and just past the cap", () => {
  const harbor = record(harborlane);
  const ten = quotePlan(harbor, "growth", 10, ["sso"]);
  assert.equal(ten.monthly_cents, 10 * 1600);
  assert.equal(ten.lines.filter((line) => line.kind === "bracket").length, 1);
  const eleven = quotePlan(harbor, "growth", 11, ["sso"]);
  assert.equal(eleven.monthly_cents, 10 * 1600 + 1200);
  const twelve = quotePlan(harbor, "growth", 12, ["sso"]);
  assert.equal(twelve.monthly_cents, 18400);
  assert.match(twelve.lines[0].formula, /seats 1–10 × 1600 cents/);
  assert.match(twelve.lines[1].formula, /seats 11–12 × 1200 cents/);
  assertBalanced(twelve);
  assert.equal(quotePlan(harbor, "desk", 8, ["sso"]).monthly_cents, 8 * 900 + 2500);
  assert.match(quotePlan(harbor, "desk", 9, ["sso"]).reason, /at most 8/);
  assert.equal(quotePlan(harbor, "scale", 12, ["sso"]).monthly_cents, 10000 + 12 * 900);
  assert.match(quotePlan(harbor, "scale", 9, ["sso"]).reason, /at least 10/);
});

test("12 seats with SSO ranks Northline Org, and a live seat-price edit flips it", () => {
  const records = [lumenboard, northline, harborlane].map((item) => record(item));
  const first = rankRecords(records, { seats: 12, requiredFeatures: ["sso"], budgetCents: 40000 });
  assert.equal(first.ok, true);
  assert.equal(first.winner.vendor_id, "northline");
  assert.equal(first.winner.plan_id, "org");
  assert.equal(first.winner.monthly_cents, 15200);
  assert.equal(first.winner.display, "$152.00");
  assert.equal(first.seat_citation.kind, "buyer_page");
  assert.equal(first.budget_citation.value, 40000);
  assert.deepEqual(
    first.ranked.map((quote) => [quote.vendor_id, quote.plan_id, quote.monthly_cents]),
    [
      ["northline", "org", 15200],
      ["harborlane", "growth", 18400],
      ["northline", "plus", 18600],
      ["harborlane", "scale", 20800],
      ["lumenboard", "team", 21600],
      ["lumenboard", "business", 21700],
    ],
  );
  assert.deepEqual(
    first.ineligible.map((item) => [item.vendor_id, item.plan_id]).sort(),
    [["harborlane", "desk"], ["lumenboard", "starter"], ["northline", "free"]].sort(),
  );
  const edited = record(northline, {
    priceSource: "live-edit",
    editedAt: NOW,
    prices: { org: { per_seat_cents: 2000 } },
  });
  const second = rankRecords(
    [record(lumenboard), edited, record(harborlane)],
    { seats: 12, requiredFeatures: ["sso"], budgetCents: 40000 },
  );
  assert.equal(second.winner.vendor_id, "harborlane");
  assert.equal(second.winner.plan_id, "growth");
  assert.equal(second.winner.monthly_cents, 18400);
  const org = second.ranked.find((quote) => quote.plan_id === "org");
  assert.equal(org.monthly_cents, 2000 + 12 * 2000);
  assert.equal(org.lines.find((line) => line.kind === "seats").citation.unit_cents, 2000);
  assert.equal(org.lines[0].citation.price_source, "live-edit");
  assert.equal(org.total_citation.retrieved_at, NOW);
});

test("a budget on the boundary keeps the equal plan and drops one cent less", () => {
  const records = [lumenboard, northline, harborlane].map((item) => record(item));
  const exact = rankRecords(records, { seats: 12, requiredFeatures: ["sso"], budgetCents: 15200 });
  assert.equal(exact.winner.monthly_cents, 15200);
  assert.equal(exact.over_budget.length, exact.ranked.length - 1);
  const under = rankRecords(records, { seats: 12, requiredFeatures: ["sso"], budgetCents: 15199 });
  assert.equal(under.winner, null);
  assert.equal(under.cheapest.vendor_id, "northline");
  assert.equal(under.cheapest.within_budget, false);
  const open = rankRecords(records, { seats: 12, requiredFeatures: ["sso"], budgetCents: null });
  assert.equal(open.winner.plan_id, "org");
  assert.equal(open.over_budget.length, 0);
});

test("equal totals break ties by vendor id then plan id", () => {
  const left = record(catalog("alpha", "Alpha", [
    plan("same", "Same", { min: 1, max: null, base: 0, features: ["sso"], perSeat: 1000 }),
  ], []));
  const right = record(catalog("beta", "Beta", [
    plan("same", "Same", { min: 1, max: null, base: 0, features: ["sso"], perSeat: 1000 }),
  ], []));
  const ranking = rankRecords([right, left], { seats: 4, requiredFeatures: ["sso"], budgetCents: null });
  assert.equal(ranking.winner.vendor_id, "alpha");
  assert.equal(ranking.ranked[1].vendor_id, "beta");
});

test("extractRecords accepts a record, a tool result, and a fenced array", () => {
  const one = record(lumenboard);
  assert.equal(extractRecords(JSON.stringify(one)).records.length, 1);
  const wrapped = extractRecords(`The catalog is ${JSON.stringify({ result: { record: one } })} thanks`);
  assert.equal(wrapped.ok, true);
  assert.equal(wrapped.records[0].vendor.id, "lumenboard");
  const fenced = extractRecords("```json\n" + JSON.stringify([one, record(northline)]) + "\n```");
  assert.equal(fenced.records.length, 2);
  assert.match(extractRecords("twelve seats costs $152").reason, /not JSON/);
  const duplicate = extractRecords(JSON.stringify([one, one]));
  assert.match(duplicate.reason, /lumenboard/);
});

test("the three vendor sites publish the same 12-seat SSO ranking", () => {
  const records = [siteLumen, siteNorth, siteHarbor].map((item) => record(item));
  const ranking = rankRecords(records, { seats: 12, requiredFeatures: ["sso"], budgetCents: 40000 });
  assert.equal(ranking.winner.vendor_id, "northline");
  assert.equal(ranking.winner.plan_id, "org");
  assert.equal(ranking.winner.monthly_cents, 15200);
  assert.equal(ranking.winner.lines.reduce((sum, line) => sum + line.cents, 0), 15200);
});

test("the catalog store serves the published list, then a live edit, then the reset", () => {
  resetSeatPrices(northline, NOW);
  const published = readCatalog(northline, NOW);
  assert.equal(published.catalog_version, 1);
  assert.equal(published.price_source, "published");
  assert.equal(published.record.plans.find((item) => item.id === "org").seat_pricing.per_seat_cents, 1100);
  const edited = setSeatPrice(northline, "org", 2000, NOW);
  assert.equal(edited.ok, true);
  assert.equal(edited.catalog_version, 2);
  assert.equal(edited.record.price_source, "live-edit");
  assert.equal(edited.record.plans.find((item) => item.id === "org").seat_pricing.per_seat_cents, 2000);
  assert.equal(edited.record.vendor.network_url, northline.vendor.network_url);
  const again = readCatalog(northline, NOW);
  assert.equal(again.catalog_version, 2);
  const restored = resetSeatPrices(northline, NOW);
  assert.equal(restored.catalog_version, 1);
  assert.equal(restored.record.plans.find((item) => item.id === "org").seat_pricing.per_seat_cents, 1100);
  assert.match(setSeatPrice(northline, "missing", 1).reason, /No plan/);
});
