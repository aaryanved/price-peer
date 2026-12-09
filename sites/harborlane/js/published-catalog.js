// Published Harborlane prices. A live edit on this origin can change a seat price.
// It cannot change plan ids, features, or these citation URLs.

export const published = {
  vendor: {
    id: "harborlane",
    name: "Harborlane",
    page_url: "https://price-peer-harborlane.netlify.app/",
    network_url: "https://price-peer-harborlane.netlify.app/harborlane_pricing",
  },
  contact: "hello@harborlane.invalid",
  comparator_url: "https://price-peer-buyer.netlify.app/",
  plans: [
    {
      id: "desk",
      name: "Desk",
      min_seats: 1,
      max_seats: 8,
      base_price_cents: 0,
      features: [],
      seat_pricing: { model: "per_seat", included_seats: 0, per_seat_cents: 900, brackets: null },
    },
    {
      id: "growth",
      name: "Growth",
      min_seats: 1,
      max_seats: null,
      base_price_cents: 0,
      features: ["sso"],
      seat_pricing: {
        model: "brackets",
        included_seats: 0,
        per_seat_cents: null,
        brackets: [
          { up_to: 10, per_seat_cents: 1600 },
          { up_to: null, per_seat_cents: 1200 },
        ],
      },
    },
    {
      id: "scale",
      name: "Scale",
      min_seats: 10,
      max_seats: null,
      base_price_cents: 10000,
      features: ["sso", "audit_log", "scim"],
      seat_pricing: { model: "per_seat", included_seats: 0, per_seat_cents: 900, brackets: null },
    },
  ],
  add_ons: [
    { id: "sso", name: "SSO", billing: "flat", price_cents: 2500 },
  ],
  demo: {
    write_id: "desk",
    write_cents: 500,
    pin_id: "growth",
    pin_seats: 12,
    pin_features: ["sso"],
    pin_cents: 18400,
    too_many_id: "desk",
    too_many_seats: 9,
  },
};
