// The public pricing read other agent sites may call. The frame has no page, so
// this reads the published catalog and any live edit in this origin's storage.
// It returns the same prices the vendor page shows, and nothing about a buyer.

import { readCatalog } from "../js/catalog-store.js";
import { published } from "../js/published-catalog.js";

/**
 * Share the public catalog with every caller. The prices are already on the page.
 *
 * :param actions: The runtime registry facade.
 */
export function registerActions(actions) {
  actions.register({
    name: "get_pricing_catalog",
    description: "Read this vendor's public pricing record, catalog version, contact line, and Price Peer link. Call it before answering about plans or prices, and again in each turn that needs the version. It does not take a seat count or a budget. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute() {
      const view = readCatalog(published);
      return {
        record: view.record,
        catalog_version: view.catalog_version,
        price_source: view.price_source,
        edited_at: view.edited_at,
        contact: published.contact,
        compare_href: published.comparator_url,
      };
    },
  });
}
