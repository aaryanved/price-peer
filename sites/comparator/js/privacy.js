// Private context on Price Peer. The network's allow list is the only thing that
// may cross to a vendor. Seat count and budget are not on that list.

export const HELD_FIELDS = ["seat_count", "budget_cents", "quote_currency", "backend_token"];
export const ALLOWED_DOWNSTREAM = ["quote_currency"];

/**
 * Compare keys the runtime forwarded with the fields this page holds.
 *
 * :param sentKeys: Keys present on the peer request after the allow filter.
 * :return: sent keys, withheld keys, and the published allow list.
 */
export function privacyReport(sentKeys) {
  const sent = [...sentKeys].sort();
  return {
    sent,
    withheld: HELD_FIELDS.filter((key) => !sent.includes(key)),
    allowed_downstream: [...ALLOWED_DOWNSTREAM],
  };
}
