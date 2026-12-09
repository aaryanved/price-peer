// Live price edits stay in this browser, on the vendor's origin.
// The published catalog in source is the default. A same-browser edit is written
// to localStorage so a caller site's hidden frame, which is a different document
// on this origin, reads the edited price. Only seat prices change. Plan ids,
// features, and citation URLs stay on the published record.

import { editableSeatCents, overlayPlan, toRecord } from "./pricing-record.js";

const memory = new Map();

/**
 * Drop every live edit. Tests use this so one process does not leak into the next file.
 */
export function clearCatalogMemory() {
  memory.clear();
  try {
    if (typeof localStorage !== "undefined") {
      const prefix = "price-peer.catalog.";
      const keys = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key && key.startsWith(prefix)) {
          keys.push(key);
        }
      }
      for (const key of keys) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Node has no localStorage. The memory map is enough there.
  }
}

/**
 * Read the record a visitor or a peer should see right now.
 *
 * :param published: The vendor's published catalog module.
 * :param retrievedAt: ISO time for the citation. Defaults to now.
 * :return: The record plus the catalog version.
 */
export function readCatalog(published, retrievedAt = new Date().toISOString()) {
  const envelope = readEnvelope(published.vendor.id);
  return {
    record: toRecord(published, {
      retrievedAt,
      priceSource: envelope ? "live-edit" : "published",
      editedAt: envelope ? envelope.edited_at : null,
      prices: envelope ? envelope.prices : null,
    }),
    catalog_version: envelope ? envelope.revision : 1,
    price_source: envelope ? "live-edit" : "published",
    edited_at: envelope ? envelope.edited_at : null,
  };
}

/**
 * Replace one plan's editable seat price.
 *
 * :param published: The vendor's published catalog.
 * :param planId: A published plan id.
 * :param cents: The new per-seat price, or the first bracket's price.
 * :param editedAt: ISO time. Defaults to now.
 * :return: The updated readCatalog() value, or a refusal.
 */
export function setSeatPrice(published, planId, cents, editedAt = new Date().toISOString()) {
  const plan = published.plans.find((item) => item.id === planId);
  if (!plan) {
    return { ok: false, reason: `No plan with id ${planId}.`, field: "id" };
  }
  if (!Number.isInteger(cents) || cents < 0 || cents > 10000000) {
    return { ok: false, reason: "Seat price must be a whole number of cents from 0 to 10000000.", field: "cents" };
  }
  const current = readEnvelope(published.vendor.id);
  const prices = { ...(current ? current.prices : {}) };
  if (plan.seat_pricing.model === "brackets") {
    prices[planId] = { ...(prices[planId] || {}), bracket0_cents: cents };
  } else {
    prices[planId] = { ...(prices[planId] || {}), per_seat_cents: cents };
  }
  writeEnvelope(published.vendor.id, {
    revision: current ? current.revision + 1 : 2,
    edited_at: editedAt,
    prices,
  });
  return { ok: true, ...readCatalog(published, editedAt) };
}

/**
 * Restore the published list.
 *
 * :param published: The vendor's published catalog.
 * :param retrievedAt: ISO time for the restored citation.
 * :return: The published catalog read.
 */
export function resetSeatPrices(published, retrievedAt = new Date().toISOString()) {
  memory.delete(published.vendor.id);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(storageKey(published.vendor.id));
    }
  } catch {
    // Ignore a store this document cannot use.
  }
  return { ok: true, ...readCatalog(published, retrievedAt) };
}

/**
 * The seat price currently in effect for one plan.
 *
 * :param published: The vendor's published catalog.
 * :param planId: A published plan id.
 * :return: Integer cents, or null when the plan does not exist.
 */
export function currentSeatCents(published, planId) {
  const view = readCatalog(published, "2026-12-09T00:00:00.000Z");
  const plan = view.record.plans.find((item) => item.id === planId);
  return plan ? editableSeatCents(plan) : null;
}

function readEnvelope(vendorId) {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(storageKey(vendorId));
      if (raw) {
        return JSON.parse(raw);
      }
    }
  } catch {
    // Fall through to the in-document copy.
  }
  return memory.get(vendorId) || null;
}

function writeEnvelope(vendorId, envelope) {
  memory.set(vendorId, envelope);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(storageKey(vendorId), JSON.stringify(envelope));
    }
  } catch {
    // The in-document copy still serves this page.
  }
}

function storageKey(vendorId) {
  return `price-peer.catalog.${vendorId}.v1`;
}

// overlayPlan is part of the public record helper. Re-exported for tests that
// want to show a price edit without touching storage.
export { overlayPlan };
