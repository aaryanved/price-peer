// Exact monthly price math for a pricing record.
// Every cent is an integer. The model is not asked to multiply anything here.

import { FEATURES, validatePricingRecord } from "./pricing-record.js";

const FEATURE_LABEL = {
  sso: "SSO",
  audit_log: "audit log",
  scim: "SCIM",
};

/**
 * Format integer cents as dollars.
 *
 * :param cents: Integer cents. Negative values keep a leading minus.
 * :return: A string such as "$152.00".
 */
export function formatCents(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars}.${remainder}`;
}

/**
 * Quote one plan for a seat count and a set of required features.
 *
 * :param record: A valid pricing record.
 * :param planId: The plan id.
 * :param seats: Integer seat count, at least 1.
 * :param requiredFeatures: Feature ids the buyer needs. Defaults to none.
 * :return: A quote, or {ok: false, reason}.
 */
export function quotePlan(record, planId, seats, requiredFeatures = []) {
  const check = validatePricingRecord(record);
  if (!check.ok) {
    return { ok: false, reason: check.errors[0] };
  }
  if (!Number.isInteger(seats) || seats < 1) {
    return { ok: false, reason: "Seat count must be a whole number of at least 1." };
  }
  if (!Array.isArray(requiredFeatures) || requiredFeatures.some((feature) => !FEATURES.includes(feature))) {
    return { ok: false, reason: "Required features must be sso, audit_log, or scim." };
  }
  const plan = record.plans.find((item) => item.id === planId);
  if (!plan) {
    return { ok: false, reason: `No plan with id ${planId}.` };
  }
  if (seats < plan.min_seats) {
    return { ok: false, reason: `${plan.name} requires at least ${plan.min_seats} seats.` };
  }
  if (plan.max_seats != null && seats > plan.max_seats) {
    return { ok: false, reason: `${plan.name} allows at most ${plan.max_seats} seats.` };
  }
  const lines = [];
  if (plan.base_price_cents > 0) {
    lines.push(line({
      kind: "base",
      label: `${plan.name} base fee`,
      cents: plan.base_price_cents,
      formula: `base fee ${plan.base_price_cents} cents`,
      record,
      plan,
      field: `plans.${plan.id}.base_price_cents`,
      unitCents: plan.base_price_cents,
    }));
  }
  const seatLines = seatLinesFor(record, plan, seats);
  if (!seatLines.ok) {
    return seatLines;
  }
  lines.push(...seatLines.lines);
  for (const feature of requiredFeatures) {
    if (plan.features.includes(feature)) {
      lines.push(line({
        kind: "included_feature",
        label: `${FEATURE_LABEL[feature]} included`,
        cents: 0,
        formula: `${feature} is included in ${plan.name}`,
        record,
        plan,
        field: `plans.${plan.id}.features`,
        unitCents: 0,
      }));
      continue;
    }
    const addOn = record.add_ons.find((item) => item.id === feature);
    if (!addOn) {
      return { ok: false, reason: `${plan.name} has no published price for ${FEATURE_LABEL[feature]}.` };
    }
    const cents = addOn.billing === "flat" ? addOn.price_cents : seats * addOn.price_cents;
    const formula = addOn.billing === "flat"
      ? `${feature} add-on flat fee ${addOn.price_cents} cents`
      : `${feature} add-on, ${seats} seats × ${addOn.price_cents} cents`;
    lines.push(line({
      kind: "add_on",
      label: `${FEATURE_LABEL[feature]} add-on`,
      cents,
      formula,
      record,
      plan,
      field: `add_ons.${feature}.price_cents`,
      unitCents: addOn.price_cents,
    }));
  }
  const monthly = lines.reduce((sum, item) => sum + item.cents, 0);
  return {
    ok: true,
    vendor_id: record.vendor.id,
    vendor_name: record.vendor.name,
    plan_id: plan.id,
    plan_name: plan.name,
    seats,
    required_features: [...requiredFeatures],
    monthly_cents: monthly,
    display: formatCents(monthly),
    lines,
    total_citation: {
      kind: "calculator",
      field: "monthly_cents",
      cents: monthly,
      formula: lines.map((item) => item.formula).join(" + ") || "0 cents",
      schema: record.schema,
      vendor_id: record.vendor.id,
      plan_id: plan.id,
      page_url: record.vendor.page_url,
      network_url: record.vendor.network_url,
      price_source: record.price_source,
      edited_at: record.edited_at,
      retrieved_at: record.retrieved_at,
    },
  };
}

/**
 * Rank every plan in every record for the buyer's private seat count and budget.
 * Budget null means no cap. A plan over the cap stays in the list and is not the winner.
 *
 * :param records: Valid pricing records.
 * :param need: seats, requiredFeatures, and optional budgetCents.
 * :return: The ranking. ok is false only when a record or the seat count is unusable.
 */
export function rankRecords(records, need) {
  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, reason: "Rank at least one pricing record." };
  }
  for (const record of records) {
    const check = validatePricingRecord(record);
    if (!check.ok) {
      return { ok: false, reason: check.errors[0] };
    }
  }
  const seats = need.seats;
  const required = need.requiredFeatures || [];
  const budget = need.budgetCents == null ? null : need.budgetCents;
  if (budget != null && (!Number.isInteger(budget) || budget < 0)) {
    return { ok: false, reason: "Budget must be a non-negative integer number of cents, or empty." };
  }
  const ranked = [];
  const ineligible = [];
  for (const record of records) {
    for (const plan of record.plans) {
      const quote = quotePlan(record, plan.id, seats, required);
      if (!quote.ok) {
        ineligible.push({
          vendor_id: record.vendor.id,
          vendor_name: record.vendor.name,
          plan_id: plan.id,
          plan_name: plan.name,
          reason: quote.reason,
        });
        continue;
      }
      const within = budget == null || quote.monthly_cents <= budget;
      ranked.push({ ...quote, within_budget: within });
    }
  }
  ranked.sort((a, b) => a.monthly_cents - b.monthly_cents
    || a.vendor_id.localeCompare(b.vendor_id)
    || a.plan_id.localeCompare(b.plan_id));
  const affordable = ranked.filter((quote) => quote.within_budget);
  const overBudget = ranked.filter((quote) => !quote.within_budget);
  return {
    ok: true,
    seats,
    seat_citation: { kind: "buyer_page", field: "seat_count", value: seats },
    budget_cents: budget,
    budget_citation: { kind: "buyer_page", field: "budget_cents", value: budget },
    required_features: [...required],
    currency: "USD",
    math: "integer cents in pricing-calculator.js",
    winner: affordable[0] || null,
    cheapest: ranked[0] || null,
    ranked,
    over_budget: overBudget,
    ineligible,
  };
}

function seatLinesFor(record, plan, seats) {
  const pricing = plan.seat_pricing;
  if (pricing.model === "per_seat") {
    const billable = Math.max(0, seats - pricing.included_seats);
    const cents = billable * pricing.per_seat_cents;
    return {
      ok: true,
      lines: [line({
        kind: "seats",
        label: `${plan.name} seats`,
        cents,
        formula: `${billable} billable seats × ${pricing.per_seat_cents} cents (${pricing.included_seats} included)`,
        record,
        plan,
        field: `plans.${plan.id}.seat_pricing.per_seat_cents`,
        unitCents: pricing.per_seat_cents,
      })],
    };
  }
  const lines = [];
  let start = 1;
  let remaining = seats;
  for (let index = 0; index < pricing.brackets.length && remaining > 0; index += 1) {
    const bracket = pricing.brackets[index];
    const cap = bracket.up_to == null ? Infinity : bracket.up_to;
    const count = Math.min(remaining, cap - start + 1);
    if (count <= 0) {
      return { ok: false, reason: `${plan.name} has a gap in its seat brackets.` };
    }
    const end = start + count - 1;
    lines.push(line({
      kind: "bracket",
      label: `${plan.name} seats ${start}–${end}`,
      cents: count * bracket.per_seat_cents,
      formula: `seats ${start}–${end} × ${bracket.per_seat_cents} cents`,
      record,
      plan,
      field: `plans.${plan.id}.seat_pricing.brackets[${index}].per_seat_cents`,
      unitCents: bracket.per_seat_cents,
    }));
    remaining -= count;
    start = end + 1;
  }
  if (remaining > 0) {
    return { ok: false, reason: `${plan.name} does not publish a price for every seat.` };
  }
  return { ok: true, lines };
}

function line(spec) {
  return {
    kind: spec.kind,
    label: spec.label,
    cents: spec.cents,
    display: formatCents(spec.cents),
    formula: spec.formula,
    citation: {
      kind: "vendor_record",
      schema: spec.record.schema,
      vendor_id: spec.record.vendor.id,
      vendor_name: spec.record.vendor.name,
      plan_id: spec.plan.id,
      plan_name: spec.plan.name,
      field: spec.field,
      unit_cents: spec.unitCents,
      page_url: spec.record.vendor.page_url,
      network_url: spec.record.vendor.network_url,
      price_source: spec.record.price_source,
      edited_at: spec.record.edited_at,
      retrieved_at: spec.record.retrieved_at,
    },
  };
}
