// Page behavior for a fictional vendor. The buttons and the assistant call these
// methods, and the pricing calculator is the only place that multiplies cents.

import { formatCents, quotePlan } from "./pricing-calculator.js";
import { readCatalog, resetSeatPrices, setSeatPrice } from "./catalog-store.js";
import { editableSeatCents } from "./pricing-record.js";

/**
 * Build the page object the assistant and the buttons share.
 *
 * :param published: This vendor's published catalog.
 * :return: {page, mount}.
 */
export function createVendorApp(published) {
  const page = new VendorPage(published);
  return {
    page,
    mount() {
      page.mount();
    },
  };
}

class VendorPage {
  /**
   * Remember the published catalog. Live edits live in the catalog store.
   *
   * :param published: This vendor's published catalog.
   */
  constructor(published) {
    this.published = published;
    this.pinned = null;
    this.status = "";
    this.citedVersion = null;
    this.citedSource = null;
    this.citedAt = null;
  }

  /**
   * Draw the catalog and connect the page's own buttons. Does not move focus.
   */
  mount() {
    this.render();
    document.getElementById("save-price").addEventListener("click", () => {
      const cents = document.getElementById("price-cents");
      const result = this.setPlanPrice({
        id: document.getElementById("price-plan").value,
        cents: Number(cents.value),
      });
      cents.setCustomValidity(result.ok ? "" : result.reason);
      if (!result.ok) {
        cents.reportValidity();
      }
    });
    document.getElementById("reset-prices").addEventListener("click", () => {
      this.resetPrices();
    });
    document.getElementById("pin-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.pinQuote(this.pinArgumentsFromForm());
    });
  }

  /**
   * Read the public catalog and this visitor's pinned quote.
   *
   * :return: Plain JSON.
   */
  getState() {
    const probe = readCatalog(this.published, this.citedAt || "2026-12-09T00:00:00.000Z");
    if (this.citedVersion !== probe.catalog_version || this.citedSource !== probe.price_source) {
      this.citedVersion = probe.catalog_version;
      this.citedSource = probe.price_source;
      this.citedAt = new Date().toISOString();
    }
    const view = readCatalog(this.published, this.citedAt);
    return {
      fictional: true,
      vendor: { ...view.record.vendor },
      catalog_version: view.catalog_version,
      price_source: view.price_source,
      edited_at: view.edited_at,
      record: view.record,
      contact: document.getElementById("contact").textContent.trim(),
      compare_href: document.getElementById("compare-link").getAttribute("href"),
      pinned: this.pinned ? { ...this.pinned } : null,
    };
  }

  /**
   * The public catalog a peer is allowed to see. No pinned quote.
   *
   * :return: The record, version, and the page's public links.
   */
  publicCatalog() {
    const state = this.getState();
    return {
      record: state.record,
      catalog_version: state.catalog_version,
      price_source: state.price_source,
      edited_at: state.edited_at,
      contact: state.contact,
      compare_href: state.compare_href,
    };
  }

  /**
   * Quote a plan without changing the page.
   *
   * :param args: id, seats, and optional features.
   * :return: The calculator quote, or a refusal.
   */
  quoteSeats(args) {
    const view = readCatalog(this.published);
    const quote = quotePlan(view.record, args.id, args.seats, args.features || []);
    if (!quote.ok) {
      return { ok: false, reason: quote.reason, field: "seats" };
    }
    return quote;
  }

  /**
   * Change one published seat price. The visitor can restore the list.
   *
   * :param args: id and cents.
   * :return: The new state, or a refusal. Changes nothing on refusal.
   */
  setPlanPrice(args) {
    const result = setSeatPrice(this.published, args.id, args.cents);
    if (!result.ok) {
      this.status = result.reason;
      this.paintStatus();
      return { ok: false, reason: result.reason, field: result.field || "cents" };
    }
    this.status = "";
    this.render();
    return { ok: true, ...this.getState() };
  }

  /**
   * Put the published seat prices back.
   *
   * :return: The restored state.
   */
  resetPrices() {
    resetSeatPrices(this.published);
    this.status = "";
    this.render();
    return { ok: true, ...this.getState() };
  }

  /**
   * Check a pin without storing it.
   *
   * :param args: The pin_quote arguments.
   * :return: The quote and trimmed note, or a refusal.
   */
  checkPin(args) {
    const view = readCatalog(this.published);
    if (args.expected_catalog_version !== view.catalog_version) {
      return {
        ok: false,
        reason: `The catalog is version ${view.catalog_version}. Read it again and pass that version.`,
        field: "expected_catalog_version",
      };
    }
    const quote = quotePlan(view.record, args.id, args.seats, args.features || []);
    if (!quote.ok) {
      return { ok: false, reason: quote.reason, field: "seats" };
    }
    if (args.expected_monthly_cents !== quote.monthly_cents) {
      return {
        ok: false,
        reason: `${quote.plan_name} for ${quote.seats} seats is ${quote.display} a month, not the amount passed in.`,
        field: "expected_monthly_cents",
      };
    }
    const note = typeof args.note === "string" ? args.note.trim() : "";
    if (note.length > 80) {
      return { ok: false, reason: "The note must be 80 characters or fewer.", field: "note" };
    }
    return { ok: true, quote, note, catalog_version: view.catalog_version };
  }

  /**
   * Store a pin the page cannot remove.
   *
   * :param args: The pin_quote arguments.
   * :return: The pin, or a refusal that leaves the previous pin in place.
   */
  pinQuote(args) {
    const check = this.checkPin(args);
    if (!check.ok) {
      this.status = check.reason;
      this.paintStatus();
      return check;
    }
    this.pinned = {
      plan_id: check.quote.plan_id,
      plan_name: check.quote.plan_name,
      seats: check.quote.seats,
      features: check.quote.required_features,
      monthly_cents: check.quote.monthly_cents,
      display: check.quote.display,
      note: check.note,
      catalog_version: check.catalog_version,
      pinned_at: check.quote.total_citation.retrieved_at,
    };
    this.status = "";
    this.render();
    return { ok: true, pinned: { ...this.pinned }, ...this.getState() };
  }

  /**
   * Read the pin form. The assistant does not use this path.
   *
   * :return: Arguments for pinQuote.
   */
  pinArgumentsFromForm() {
    const features = [];
    if (document.getElementById("pin-sso").checked) {
      features.push("sso");
    }
    return {
      id: document.getElementById("pin-plan").value,
      seats: Number(document.getElementById("pin-seats").value),
      features,
      expected_monthly_cents: Number(document.getElementById("pin-cents").value),
      expected_catalog_version: Number(document.getElementById("pin-version").value),
      note: document.getElementById("pin-note").value,
    };
  }

  /**
   * Draw the catalog, the editor, and the pinned quote.
   */
  render() {
    const view = readCatalog(this.published);
    const board = document.getElementById("plan-board");
    board.replaceChildren();
    for (const plan of view.record.plans) {
      const card = document.createElement("article");
      const title = document.createElement("h3");
      title.textContent = plan.name;
      const body = document.createElement("p");
      body.textContent = this.describePlan(plan);
      card.append(title, body);
      board.append(card);
    }
    this.fillSelect("price-plan", view.record.plans);
    this.fillSelect("pin-plan", view.record.plans);
    document.getElementById("pin-version").value = String(view.catalog_version);
    document.getElementById("source-line").textContent = view.price_source === "live-edit"
      ? `Live edit on this browser, catalog version ${view.catalog_version}. Price Peer reads this list when you ask again.`
      : "Showing the published list, catalog version 1.";
    document.getElementById("pinned-quote").textContent = this.pinned
      ? `Pinned ${this.pinned.plan_name} for ${this.pinned.seats} seats at ${this.pinned.display} a month.`
      : "No quote is pinned.";
    document.getElementById("contact").textContent = this.published.contact;
    const link = document.getElementById("compare-link");
    link.setAttribute("href", this.published.comparator_url);
    link.textContent = "Compare on Price Peer";
    this.paintStatus();
  }

  /**
   * One line a person can read for a plan. Amounts come from formatCents.
   *
   * :param plan: A plan from the current record.
   * :return: The line.
   */
  describePlan(plan) {
    const cap = plan.max_seats == null ? "no seat cap" : `up to ${plan.max_seats} seats`;
    const features = plan.features.length ? plan.features.join(", ") : "no bundled SSO";
    let model;
    if (plan.seat_pricing.model === "brackets") {
      model = plan.seat_pricing.brackets.map((bracket, index) => {
        const price = formatCents(bracket.per_seat_cents);
        if (index === 0) {
          return `${price} through seat ${bracket.up_to}`;
        }
        return bracket.up_to == null ? `then ${price}` : `then ${price} through seat ${bracket.up_to}`;
      }).join(", ");
    } else {
      const base = plan.base_price_cents ? `${formatCents(plan.base_price_cents)} base plus ` : "";
      model = `${base}${formatCents(editableSeatCents(plan))} per seat after ${plan.seat_pricing.included_seats} included`;
    }
    return `${model}. ${features}. Minimum ${plan.min_seats} seats, ${cap}.`;
  }

  /**
   * Fill a plan menu without dropping the current choice.
   *
   * :param id: The select element's id.
   * :param plans: The current plans.
   */
  fillSelect(id, plans) {
    const select = document.getElementById(id);
    const current = select.value;
    select.replaceChildren();
    for (const plan of plans) {
      select.append(new Option(plan.name, plan.id));
    }
    if (plans.some((plan) => plan.id === current)) {
      select.value = current;
    }
  }

  /**
   * Show the latest refusal, or clear it. Does not move focus.
   */
  paintStatus() {
    document.getElementById("page-status").textContent = this.status;
  }
}
