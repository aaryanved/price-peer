// Registers this vendor's operations with the agent runtime.
// Only the names in agent-manifest.json actions.agentTools become website_* tools.

import { App } from "./js/app.js";

const PLAN_IDS = App.page.published.plans.map((plan) => plan.id);

/**
 * Register the vendor actions. The bridge file registers only the public read.
 *
 * :param actions: The runtime registry facade.
 */
export function registerActions(actions) {
  actions.register(catalogAction());
  actions.register(quoteAction());
  actions.register(priceAction());
  actions.register(resetAction());
  actions.register(pinAction());
}

function catalogAction() {
  return {
    name: "get_pricing_catalog",
    description: "Read this vendor's public pricing record, catalog version, contact line, and Price Peer link. Call it before answering about plans or prices, and again in each turn that needs the version. It does not take a seat count or a budget. Changes nothing.",
    effect: "read",
    inputSchema: emptySchema(),
    execute() {
      return App.page.publicCatalog();
    },
  };
}

function quoteAction() {
  return {
    name: "quote_seats",
    description: "Quote one published plan for a seat count using this page's calculator. Call it when the visitor gives a seat count. Pass id and seats, and features they asked for, such as sso. Returns the monthly total with a citation on every line. Do not multiply prices yourself. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "seats"],
      properties: {
        id: {
          type: "string",
          enum: PLAN_IDS,
          description: "A plan id from website_get_pricing_catalog.",
        },
        seats: {
          type: "integer",
          minimum: 1,
          maximum: 10000,
          description: "How many seats the visitor asked about.",
        },
        features: {
          type: "array",
          items: { type: "string", enum: ["sso", "audit_log", "scim"] },
          description: "Features the visitor requires. Omit it when they did not name one.",
        },
      },
    },
    execute(args) {
      return App.page.quoteSeats(args);
    },
  };
}

function priceAction() {
  return {
    name: "set_plan_price",
    description: "Call it only when the visitor asks to change a seat price on this page. Pass a plan id and the new price in US cents. On a bracket plan this sets the first bracket. The visitor can restore the published list. Does not pin a quote.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "cents"],
      properties: {
        id: {
          type: "string",
          enum: PLAN_IDS,
          description: "A plan id from website_get_pricing_catalog.",
        },
        cents: {
          type: "integer",
          minimum: 0,
          maximum: 10000000,
          description: "The new per-seat price in US cents, from the visitor.",
        },
      },
    },
    execute(args) {
      return App.page.setPlanPrice(args);
    },
  };
}

function resetAction() {
  return {
    name: "reset_prices",
    description: "Call it only when the visitor asks to restore the published seat prices. Clears live edits on this page.",
    effect: "write",
    inputSchema: emptySchema(),
    execute() {
      return App.page.resetPrices();
    },
  };
}

function pinAction() {
  return {
    name: "pin_quote",
    description: "Pin a monthly quote the visitor cannot remove on this page. In the same turn, call website_get_pricing_catalog and website_quote_seats again, then pass that catalog version and that monthly cent total. Pass the plan id, the seat count, and any features such as sso. An optional note is at most 80 characters.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "seats", "expected_monthly_cents", "expected_catalog_version"],
      properties: {
        id: {
          type: "string",
          enum: PLAN_IDS,
          description: "A plan id from website_get_pricing_catalog.",
        },
        seats: {
          type: "integer",
          minimum: 1,
          maximum: 10000,
          description: "The seat count the visitor wants quoted.",
        },
        features: {
          type: "array",
          items: { type: "string", enum: ["sso", "audit_log", "scim"] },
          description: "Features the quote must include. Omit it when they asked for none.",
        },
        expected_monthly_cents: {
          type: "integer",
          minimum: 0,
          maximum: 100000000,
          description: "The monthly_cents just returned by website_quote_seats in this turn.",
        },
        expected_catalog_version: {
          type: "integer",
          minimum: 0,
          maximum: 1000000,
          description: "The catalog_version just returned by website_get_pricing_catalog in this turn.",
        },
        note: {
          type: "string",
          maxLength: 80,
          description: "An optional note from the visitor, at most 80 characters.",
        },
      },
    },
    execute(args) {
      return App.page.pinQuote(args);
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
