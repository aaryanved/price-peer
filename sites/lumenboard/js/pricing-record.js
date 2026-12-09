// The public pricing-record format vendors publish and Price Peer ranks.
// Money is integer US cents. Nothing in this file multiplies prices; the
// calculator does that. A record is public catalog data: it has no buyer
// seat count and no buyer budget.

export const SCHEMA_ID = "price-peer/pricing-record/v1";

export const FEATURES = ["sso", "audit_log", "scim"];

const FEATURE_SET = new Set(FEATURES);

/**
 * Build the published record shape from a vendor's static catalog.
 * Timestamps and live price edits are applied by the catalog store.
 *
 * :param published: Vendor id, name, urls, plans and add-ons.
 * :param options: retrievedAt, priceSource, editedAt, and optional plan overlays.
 * :return: A pricing record object.
 */
export function toRecord(published, options = {}) {
  const retrievedAt = options.retrievedAt || new Date().toISOString();
  return {
    schema: SCHEMA_ID,
    vendor: {
      id: published.vendor.id,
      name: published.vendor.name,
      page_url: published.vendor.page_url,
      network_url: published.vendor.network_url,
    },
    currency: "USD",
    billing_period: "monthly",
    price_source: options.priceSource || "published",
    edited_at: options.editedAt || null,
    retrieved_at: retrievedAt,
    plans: published.plans.map((plan) => overlayPlan(plan, options.prices?.[plan.id])),
    add_ons: published.add_ons.map((addOn) => ({ ...addOn })),
  };
}

/**
 * Copy one plan, replacing only the seat price a visitor edited.
 *
 * :param plan: The published plan.
 * :param overlay: Optional per_seat_cents or bracket0_cents.
 * :return: A plan copy.
 */
export function overlayPlan(plan, overlay) {
  const next = clone(plan);
  if (!overlay) {
    return next;
  }
  if (next.seat_pricing.model === "per_seat" && overlay.per_seat_cents != null) {
    next.seat_pricing.per_seat_cents = overlay.per_seat_cents;
  }
  if (next.seat_pricing.model === "brackets" && overlay.bracket0_cents != null) {
    next.seat_pricing.brackets[0].per_seat_cents = overlay.bracket0_cents;
  }
  if (overlay.base_price_cents != null) {
    next.base_price_cents = overlay.base_price_cents;
  }
  return next;
}

/**
 * The seat price the vendor page editor shows and changes.
 *
 * :param plan: A plan from a pricing record.
 * :return: Integer cents.
 */
export function editableSeatCents(plan) {
  if (plan.seat_pricing.model === "brackets") {
    return plan.seat_pricing.brackets[0].per_seat_cents;
  }
  return plan.seat_pricing.per_seat_cents;
}

/**
 * Check a value against the pricing-record rules.
 *
 * :param record: The value to check.
 * :return: {ok: true} or {ok: false, errors}.
 */
export function validatePricingRecord(record) {
  const errors = [];
  if (!isObject(record)) {
    return { ok: false, errors: ["A pricing record must be an object."] };
  }
  if (record.schema !== SCHEMA_ID) {
    errors.push(`schema must be ${SCHEMA_ID}.`);
  }
  checkVendor(record.vendor, errors);
  if (record.currency !== "USD") {
    errors.push("currency must be USD.");
  }
  if (record.billing_period !== "monthly") {
    errors.push("billing_period must be monthly.");
  }
  if (record.price_source !== "published" && record.price_source !== "live-edit") {
    errors.push("price_source must be published or live-edit.");
  }
  if (record.edited_at != null && !isIso(record.edited_at)) {
    errors.push("edited_at must be null or an ISO timestamp.");
  }
  if (!isIso(record.retrieved_at)) {
    errors.push("retrieved_at must be an ISO timestamp.");
  }
  if (!Array.isArray(record.plans) || record.plans.length === 0) {
    errors.push("plans must be a non-empty array.");
  } else {
    const ids = new Set();
    for (const plan of record.plans) {
      checkPlan(plan, ids, errors);
    }
  }
  if (!Array.isArray(record.add_ons)) {
    errors.push("add_ons must be an array.");
  } else {
    const ids = new Set();
    for (const addOn of record.add_ons) {
      checkAddOn(addOn, ids, errors);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

/**
 * Pull pricing records out of a model-passed JSON string.
 * Accepts a record, an array of records, or a tool result that contains them.
 * Prose without JSON does not yield a record.
 *
 * :param text: The records_json argument.
 * :return: {ok: true, records} or {ok: false, reason}.
 */
export function extractRecords(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, reason: "Pass the vendor pricing records as JSON." };
  }
  let parsed;
  try {
    parsed = parseLooseJson(text);
  } catch (error) {
    return { ok: false, reason: "That text is not JSON containing a pricing record." };
  }
  const records = [];
  collectRecords(parsed, records, 0);
  if (!records.length) {
    return { ok: false, reason: "No pricing record was found in that JSON." };
  }
  const seen = new Set();
  for (const record of records) {
    const check = validatePricingRecord(record);
    if (!check.ok) {
      return { ok: false, reason: check.errors[0] };
    }
    if (seen.has(record.vendor.id)) {
      return { ok: false, reason: `Two records use the vendor id ${record.vendor.id}.` };
    }
    seen.add(record.vendor.id);
  }
  return { ok: true, records };
}

function checkVendor(vendor, errors) {
  if (!isObject(vendor)) {
    errors.push("vendor must be an object.");
    return;
  }
  if (typeof vendor.id !== "string" || !/^[a-z][a-z0-9-]{0,40}$/.test(vendor.id)) {
    errors.push("vendor.id must be a short lowercase id.");
  }
  if (typeof vendor.name !== "string" || !vendor.name.trim()) {
    errors.push("vendor.name is required.");
  }
  for (const key of ["page_url", "network_url"]) {
    if (typeof vendor[key] !== "string" || !/^https?:\/\//.test(vendor[key])) {
      errors.push(`vendor.${key} must be an http(s) URL.`);
    }
  }
}

function checkPlan(plan, ids, errors) {
  if (!isObject(plan)) {
    errors.push("each plan must be an object.");
    return;
  }
  const label = typeof plan.id === "string" ? plan.id : "(missing id)";
  if (typeof plan.id !== "string" || !/^[a-z][a-z0-9-]{0,40}$/.test(plan.id)) {
    errors.push(`plan ${label} has an invalid id.`);
  } else if (ids.has(plan.id)) {
    errors.push(`plan id ${plan.id} is repeated.`);
  } else {
    ids.add(plan.id);
  }
  if (typeof plan.name !== "string" || !plan.name.trim()) {
    errors.push(`plan ${label} needs a name.`);
  }
  if (!isInt(plan.min_seats) || plan.min_seats < 1) {
    errors.push(`plan ${label} min_seats must be an integer of at least 1.`);
  }
  if (plan.max_seats != null && (!isInt(plan.max_seats) || plan.max_seats < plan.min_seats)) {
    errors.push(`plan ${label} max_seats must be null or an integer of at least min_seats.`);
  }
  if (!isInt(plan.base_price_cents) || plan.base_price_cents < 0) {
    errors.push(`plan ${label} base_price_cents must be a non-negative integer.`);
  }
  checkFeatures(plan.features, `plan ${label}`, errors);
  checkSeatPricing(plan, errors);
}

function checkSeatPricing(plan, errors) {
  const pricing = plan.seat_pricing;
  if (!isObject(pricing)) {
    errors.push(`plan ${plan.id} needs seat_pricing.`);
    return;
  }
  if (pricing.model === "per_seat") {
    if (!isInt(pricing.included_seats) || pricing.included_seats < 0) {
      errors.push(`plan ${plan.id} included_seats must be a non-negative integer.`);
    }
    if (!isInt(pricing.per_seat_cents) || pricing.per_seat_cents < 0) {
      errors.push(`plan ${plan.id} per_seat_cents must be a non-negative integer.`);
    }
    if (pricing.brackets != null) {
      errors.push(`plan ${plan.id} uses per_seat pricing, so brackets must be null.`);
    }
    return;
  }
  if (pricing.model !== "brackets") {
    errors.push(`plan ${plan.id} seat_pricing.model must be per_seat or brackets.`);
    return;
  }
  if (pricing.included_seats !== 0) {
    errors.push(`plan ${plan.id} bracket pricing keeps included seats at 0.`);
  }
  if (pricing.per_seat_cents != null) {
    errors.push(`plan ${plan.id} bracket pricing keeps per_seat_cents null.`);
  }
  if (!Array.isArray(pricing.brackets) || pricing.brackets.length === 0) {
    errors.push(`plan ${plan.id} needs at least one bracket.`);
    return;
  }
  let previous = 0;
  pricing.brackets.forEach((bracket, index) => {
    const last = index === pricing.brackets.length - 1;
    if (!isObject(bracket) || !isInt(bracket.per_seat_cents) || bracket.per_seat_cents < 0) {
      errors.push(`plan ${plan.id} bracket ${index} needs a non-negative integer per_seat_cents.`);
      return;
    }
    if (last) {
      if (bracket.up_to != null) {
        errors.push(`plan ${plan.id} last bracket must have up_to null.`);
      }
      return;
    }
    if (!isInt(bracket.up_to) || bracket.up_to <= previous) {
      errors.push(`plan ${plan.id} bracket caps must be increasing integers.`);
    } else {
      previous = bracket.up_to;
    }
  });
}

function checkAddOn(addOn, ids, errors) {
  if (!isObject(addOn)) {
    errors.push("each add-on must be an object.");
    return;
  }
  if (!FEATURE_SET.has(addOn.id)) {
    errors.push(`add-on ${addOn.id} is not a known feature.`);
  } else if (ids.has(addOn.id)) {
    errors.push(`add-on ${addOn.id} is repeated.`);
  } else {
    ids.add(addOn.id);
  }
  if (typeof addOn.name !== "string" || !addOn.name.trim()) {
    errors.push(`add-on ${addOn.id} needs a name.`);
  }
  if (addOn.billing !== "flat" && addOn.billing !== "per_seat") {
    errors.push(`add-on ${addOn.id} billing must be flat or per_seat.`);
  }
  if (!isInt(addOn.price_cents) || addOn.price_cents < 0) {
    errors.push(`add-on ${addOn.id} price_cents must be a non-negative integer.`);
  }
}

function checkFeatures(features, label, errors) {
  if (!Array.isArray(features)) {
    errors.push(`${label} features must be an array.`);
    return;
  }
  const seen = new Set();
  for (const feature of features) {
    if (!FEATURE_SET.has(feature)) {
      errors.push(`${label} has unknown feature ${feature}.`);
    } else if (seen.has(feature)) {
      errors.push(`${label} lists ${feature} twice.`);
    } else {
      seen.add(feature);
    }
  }
}

function collectRecords(value, out, depth) {
  if (!value || typeof value !== "object" || depth > 6) {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRecords(item, out, depth + 1);
    }
    return;
  }
  if (value.schema === SCHEMA_ID) {
    out.push(value);
    return;
  }
  for (const key of ["record", "records", "result", "catalog"]) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      collectRecords(value[key], out, depth + 1);
    }
  }
}

function parseLooseJson(text) {
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // A model sometimes wraps the record in a sentence or a code fence.
    const start = trimmed.search(/[[{]/);
    if (start < 0) {
      throw new Error("no json");
    }
    return JSON.parse(extractJsonSlice(trimmed, start));
  }
}

function extractJsonSlice(text, start) {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }
    if (ch === "\"") {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      depth += 1;
    } else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }
  throw new Error("no json");
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isInt(value) {
  return typeof value === "number" && Number.isInteger(value);
}

function isIso(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
