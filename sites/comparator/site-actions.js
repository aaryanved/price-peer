// Registers the buyer desk with the agent runtime.

import { App } from "./js/app.js";
import { VENDORS } from "./js/partners.js";

const VENDOR_IDS = VENDORS.map((vendor) => vendor.id);

/**
 * Register the desk's actions.
 *
 * :param actions: The runtime registry facade.
 */
export function registerActions(actions) {
  actions.register(readAction());
  actions.register(needAction());
  actions.register(rankAction());
  actions.register(saveAction());
  actions.register(overviewAction());
}

function readAction() {
  return {
    name: "get_buyer_desk",
    description: "Read the private seat count, private budget, desk version, vendor links, last ranking, and which private-context fields may leave this page. Call it before answering about the buyer's need, and again in each turn that saves a decision. Changes nothing.",
    effect: "read",
    inputSchema: emptySchema(),
    execute() {
      return App.page.getState();
    },
  };
}

function needAction() {
  return {
    name: "set_buyer_need",
    description: "Call it only when the visitor asks to change the seat count or the monthly budget saved on this page. Pass seats and budget_cents. 400 dollars is 40000 cents. Clears a ranking that used the previous need. Does not contact a vendor.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["seats", "budget_cents"],
      properties: {
        seats: {
          type: "integer",
          minimum: 1,
          maximum: 10000,
          description: "The seat count the visitor asked to save on this page.",
        },
        budget_cents: {
          type: "integer",
          minimum: 0,
          maximum: 100000000,
          description: "The monthly budget in US cents. 400 dollars is 40000.",
        },
      },
    },
    execute(args) {
      return App.page.setBuyerNeed(args);
    },
  };
}

function rankAction() {
  return {
    name: "rank_plans",
    description: "Call it only when the visitor asks to compare or rank plans. Pass the vendors' pricing-record JSON, unchanged, in records_json. This tool reads the private seat count and budget from the page and computes every total. Do not type prices yourself. Features default to sso. Pass features as an empty array when the visitor did not ask for one.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["records_json"],
      properties: {
        records_json: {
          type: "string",
          minLength: 2,
          maxLength: 40000,
          description: "A JSON array of pricing records copied from the vendor answers.",
        },
        features: {
          type: "array",
          items: { type: "string", enum: ["sso", "audit_log", "scim"] },
          description: "Features the visitor requires. Omit it to require sso.",
        },
      },
    },
    execute(args) {
      return App.page.rankPlans(args);
    },
  };
}

function saveAction() {
  return {
    name: "save_decision",
    description: "Save the cheapest in-budget plan on this page. The visitor cannot remove it here. In the same turn, call website_get_buyer_desk and website_rank_plans again, then pass that version and that plan's vendor, id, and monthly_cents. An optional note is at most 80 characters.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["expected_vendor_id", "expected_plan_id", "expected_monthly_cents", "expected_version"],
      properties: {
        expected_vendor_id: {
          type: "string",
          enum: VENDOR_IDS,
          description: "The winner vendor_id from website_rank_plans in this turn.",
        },
        expected_plan_id: {
          type: "string",
          minLength: 1,
          maxLength: 40,
          description: "The winner plan_id from website_rank_plans in this turn.",
        },
        expected_monthly_cents: {
          type: "integer",
          minimum: 0,
          maximum: 100000000,
          description: "The winner monthly_cents from website_rank_plans in this turn.",
        },
        expected_version: {
          type: "integer",
          minimum: 0,
          maximum: 1000000,
          description: "The desk version from website_get_buyer_desk in this turn.",
        },
        note: {
          type: "string",
          maxLength: 80,
          description: "An optional note from the visitor, at most 80 characters.",
        },
      },
    },
    execute(args) {
      return App.page.saveDecision(args);
    },
  };
}

function overviewAction() {
  return {
    name: "get_public_overview",
    description: "Read the public description of Price Peer and the vendor links. It does not include the seat count or the budget. Changes nothing.",
    effect: "read",
    inputSchema: emptySchema(),
    execute() {
      return App.page.publicOverview();
    },
  };
}

function emptySchema() {
  return {
    type: "object",
    properties: {},
    additionalProperties: false,
  };
}
