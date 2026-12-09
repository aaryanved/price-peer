// Public description other agent sites may read. Seat count and budget stay
// on the visitor's Price Peer tab and are not in this result.

import { ALLOWED_DOWNSTREAM } from "../js/privacy.js";
import { VENDORS, networkUrl, pageUrl } from "../js/partners.js";

/**
 * Share the public overview. It contains no buyer need.
 *
 * :param actions: The runtime registry facade.
 */
export function registerActions(actions) {
  actions.register({
    name: "get_public_overview",
    description: "Read the public description of Price Peer and the vendor links. It does not include the seat count or the budget. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute() {
      return {
        site: "Price Peer",
        fictional: true,
        purpose: "Compares published SaaS pricing records. Does not negotiate.",
        private_fields_not_shared: ["seat_count", "budget_cents", "backend_token"],
        allowed_downstream: ALLOWED_DOWNSTREAM,
        vendors: VENDORS.map((vendor) => ({
          id: vendor.id,
          name: vendor.name,
          blurb: vendor.blurb,
          page_url: pageUrl(vendor),
          network_url: networkUrl(vendor),
        })),
      };
    },
  });
}
