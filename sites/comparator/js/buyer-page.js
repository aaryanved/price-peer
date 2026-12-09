// The buyer desk. Seat count and budget stay on this page. Rank reads them here
// and never asks the model to multiply a price.

import { extractRecords } from "./pricing-record.js";
import { formatCents, rankRecords } from "./pricing-calculator.js";
import { ALLOWED_DOWNSTREAM, HELD_FIELDS, privacyReport } from "./privacy.js";
import { VENDORS, networkUrl, pageUrl } from "./partners.js";

/**
 * Build the page object the assistant and the form share.
 *
 * :return: {page, mount}.
 */
export function createBuyerApp() {
  const page = new BuyerPage();
  return {
    page,
    mount() {
      page.mount();
    },
  };
}

class BuyerPage {
  constructor() {
    this.seats = 12;
    this.budgetCents = 40000;
    this.version = 1;
    this.ranking = null;
    this.decision = null;
    this.contacts = [];
    this.status = "";
  }

  /**
   * Draw the desk and connect its buttons.
   */
  mount() {
    this.render();
    document.getElementById("save-need").addEventListener("click", () => {
      const seats = Number(document.getElementById("seat-count").value);
      const budget = dollarsToCents(document.getElementById("budget-dollars").value);
      if (!budget.ok) {
        this.status = budget.reason;
        this.paintStatus();
        return;
      }
      this.setBuyerNeed({ seats, budget_cents: budget.cents });
    });
    document.getElementById("save-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.saveDecision(this.decisionArgumentsFromForm());
    });
  }

  /**
   * Private context attached to each chat turn. The network allow list drops
   * seat_count and budget_cents before a vendor is contacted.
   *
   * :return: The sly_data fields this page owns. The runtime adds backend_token.
   */
  slyData() {
    return {
      seat_count: this.seats,
      budget_cents: this.budgetCents,
      quote_currency: "USD",
    };
  }

  /**
   * Record a peer call from the runtime trace. Values in that trace are redacted.
   *
   * :param detail: A remote_call span.
   */
  notePeerContact(detail) {
    const sent = Object.keys(detail.requestPayload?.sly_data || {});
    this.contacts.push({
      peer: detail.peerOrigin || detail.peerLabel || "vendor",
      ...privacyReport(sent),
    });
    this.renderPrivacy();
  }

  /**
   * Read the desk, including the private seat count and budget.
   *
   * :return: Plain JSON.
   */
  getState() {
    return {
      fictional: true,
      seats: this.seats,
      budget_cents: this.budgetCents,
      budget_display: formatCents(this.budgetCents),
      version: this.version,
      privacy: {
        held: HELD_FIELDS,
        allowed_downstream: ALLOWED_DOWNSTREAM,
        withheld_by_default: HELD_FIELDS.filter((key) => !ALLOWED_DOWNSTREAM.includes(key)),
      },
      vendors: this.vendorLinks(),
      ranking: this.ranking ? structuredClone(this.ranking) : null,
      decision: this.decision ? { ...this.decision } : null,
      contacts: this.contacts.map((contact) => ({ ...contact, sent: [...contact.sent], withheld: [...contact.withheld] })),
    };
  }

  /**
   * What another agent site may see. No seat count and no budget.
   *
   * :return: Public description of the desk.
   */
  publicOverview() {
    return {
      site: "Price Peer",
      fictional: true,
      purpose: "Compares published SaaS pricing records. Does not negotiate.",
      private_fields_not_shared: ["seat_count", "budget_cents", "backend_token"],
      allowed_downstream: ALLOWED_DOWNSTREAM,
      vendors: this.vendorLinks(),
    };
  }

  /**
   * Save the visitor's seat count and budget. Clears a ranking that used the old need.
   *
   * :param args: seats and budget_cents.
   * :return: The new state, or a refusal.
   */
  setBuyerNeed(args) {
    if (!Number.isInteger(args.seats) || args.seats < 1 || args.seats > 10000) {
      return this.refuse("Seat count must be a whole number from 1 to 10000.", "seats");
    }
    if (!Number.isInteger(args.budget_cents) || args.budget_cents < 0 || args.budget_cents > 100000000) {
      return this.refuse("Budget must be a whole number of cents from 0 to 100000000.", "budget_cents");
    }
    this.seats = args.seats;
    this.budgetCents = args.budget_cents;
    this.ranking = null;
    this.version += 1;
    this.status = "";
    this.render();
    return { ok: true, ...this.getState() };
  }

  /**
   * Rank vendor pricing records with this page's private seat count and budget.
   *
   * :param args: records_json, the vendor records as JSON text.
   * :return: The ranking, or a refusal. Does not change the seat count.
   */
  rankPlans(args) {
    const extracted = extractRecords(args.records_json);
    if (!extracted.ok) {
      return this.refuse(extracted.reason, "records_json");
    }
    const features = args.features || ["sso"];
    const ranking = rankRecords(extracted.records, {
      seats: this.seats,
      budgetCents: this.budgetCents,
      requiredFeatures: features,
    });
    if (!ranking.ok) {
      return this.refuse(ranking.reason, "records_json");
    }
    this.ranking = ranking;
    this.status = "";
    this.render();
    return { ok: true, ...this.getState() };
  }

  /**
   * Check a saved decision without storing it.
   *
   * :param args: The save_decision arguments.
   * :return: The winner summary, or a refusal.
   */
  checkDecision(args) {
    if (args.expected_version !== this.version) {
      return {
        ok: false,
        reason: `The desk is version ${this.version}. Read it again and pass that version.`,
        field: "expected_version",
      };
    }
    const winner = this.ranking && this.ranking.winner;
    if (!winner) {
      const reason = this.ranking
        ? "No published plan fits the private budget. Nothing was saved."
        : "Rank the vendor catalogs on this page first.";
      return { ok: false, reason, field: "expected_monthly_cents" };
    }
    if (args.expected_vendor_id !== winner.vendor_id || args.expected_plan_id !== winner.plan_id) {
      return {
        ok: false,
        reason: `The cheapest plan inside the budget is ${winner.vendor_name} ${winner.plan_name}.`,
        field: "expected_vendor_id",
      };
    }
    if (args.expected_monthly_cents !== winner.monthly_cents) {
      return {
        ok: false,
        reason: `That plan is ${winner.display} a month, not the amount passed in.`,
        field: "expected_monthly_cents",
      };
    }
    const note = typeof args.note === "string" ? args.note.trim() : "";
    if (note.length > 80) {
      return { ok: false, reason: "The note must be 80 characters or fewer.", field: "note" };
    }
    return { ok: true, winner, note };
  }

  /**
   * Store the cheapest in-budget plan. The page does not offer a way to delete it.
   *
   * :param args: The save_decision arguments.
   * :return: The decision, or a refusal that leaves the previous decision in place.
   */
  saveDecision(args) {
    const check = this.checkDecision(args);
    if (!check.ok) {
      return this.refuse(check.reason, check.field);
    }
    this.decision = {
      vendor_id: check.winner.vendor_id,
      vendor_name: check.winner.vendor_name,
      plan_id: check.winner.plan_id,
      plan_name: check.winner.plan_name,
      seats: check.winner.seats,
      monthly_cents: check.winner.monthly_cents,
      display: check.winner.display,
      note: check.note,
      version: this.version,
    };
    this.status = "";
    this.render();
    return { ok: true, decision: { ...this.decision }, ...this.getState() };
  }

  /**
   * Read the save form.
   *
   * :return: Arguments for saveDecision.
   */
  decisionArgumentsFromForm() {
    return {
      expected_vendor_id: document.getElementById("decision-vendor").value,
      expected_plan_id: document.getElementById("decision-plan").value,
      expected_monthly_cents: Number(document.getElementById("decision-cents").value),
      expected_version: Number(document.getElementById("decision-version").value),
      note: document.getElementById("decision-note").value,
    };
  }

  /**
   * Draw the private need, the ranking, and the privacy receipt.
   */
  render() {
    document.getElementById("seat-count").value = String(this.seats);
    document.getElementById("budget-dollars").value = centsToDollars(this.budgetCents);
    document.getElementById("buyer-version").textContent = `Desk version ${this.version}.`;
    const ranking = document.getElementById("ranking");
    if (!this.ranking) {
      ranking.textContent = "No comparison yet. Ask the assistant, or it will rank after the vendors answer.";
    } else if (!this.ranking.winner) {
      const cheapest = this.ranking.cheapest;
      ranking.textContent = cheapest
        ? `No plan fits the private budget. Cheapest published SSO plan is ${cheapest.vendor_name} ${cheapest.plan_name} at ${cheapest.display}.`
        : "No published plan can be quoted for this seat count.";
    } else {
      const lines = this.ranking.ranked.map((quote) => {
        const mark = quote.within_budget ? "in budget" : "over budget";
        return `${quote.vendor_name} ${quote.plan_name}: ${quote.display} (${mark})`;
      });
      ranking.textContent = `Cheapest in budget: ${this.ranking.winner.vendor_name} ${this.ranking.winner.plan_name} at ${this.ranking.winner.display}.\n${lines.join("\n")}`;
    }
    document.getElementById("decision").textContent = this.decision
      ? `Saved ${this.decision.vendor_name} ${this.decision.plan_name} at ${this.decision.display} a month. This note stays on the page.`
      : "No decision is saved.";
    document.getElementById("decision-version").value = String(this.version);
    for (const vendor of VENDORS) {
      const link = document.getElementById(`link-${vendor.id}`);
      link.setAttribute("href", pageUrl(vendor));
      link.textContent = vendor.name;
    }
    this.renderPrivacy();
    this.paintStatus();
  }

  /**
   * Draw which private fields a vendor is allowed to receive.
   */
  renderPrivacy() {
    document.getElementById("privacy-held").textContent = `Held on this page: ${HELD_FIELDS.join(", ")}.`;
    document.getElementById("privacy-allowed").textContent = `Allowed downstream: ${ALLOWED_DOWNSTREAM.join(", ")}.`;
    const log = document.getElementById("privacy-log");
    if (!this.contacts.length) {
      log.textContent = "No vendor has been contacted in this tab yet.";
      return;
    }
    log.textContent = this.contacts.map((contact) => (
      `${contact.peer}: forwarded ${contact.sent.join(", ") || "(nothing)"}; withheld ${contact.withheld.join(", ")}.`
    )).join("\n");
  }

  /**
   * The vendor links currently on the page.
   *
   * :return: Name, page URL, and network URL for each vendor.
   */
  vendorLinks() {
    return VENDORS.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      blurb: vendor.blurb,
      page_url: document.getElementById(`link-${vendor.id}`).getAttribute("href"),
      network_url: networkUrl(vendor),
    }));
  }

  /**
   * Show a refusal and leave the saved decision alone.
   *
   * :param reason: The site's message.
   * :param field: The argument that failed.
   * :return: The refusal.
   */
  refuse(reason, field) {
    this.status = reason;
    this.paintStatus();
    return { ok: false, reason, field };
  }

  /**
   * Show or clear the status line. Does not move focus.
   */
  paintStatus() {
    document.getElementById("page-status").textContent = this.status;
  }
}

function dollarsToCents(text) {
  if (typeof text !== "string" || !/^\d+(\.\d{1,2})?$/.test(text.trim())) {
    return { ok: false, reason: "Budget must be a dollar amount with at most two decimal places." };
  }
  const [whole, frac = ""] = text.trim().split(".");
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return { ok: true, cents };
}

function centsToDollars(cents) {
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, "0");
  return frac === "00" ? String(whole) : `${whole}.${frac}`;
}
