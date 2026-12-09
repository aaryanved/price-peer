// Published Lumenboard prices. A live edit on this origin can change a seat price.
// It cannot change plan ids, features, or these citation URLs.

export const published = {
  vendor: {
    id: "lumenboard",
    name: "Lumenboard",
    page_url: "https://price-peer-lumenboard.netlify.app/",
    network_url: "https://price-peer-lumenboard.netlify.app/lumenboard_pricing",
  },
  contact: "hello@lumenboard.invalid",
  comparator_url: "https://price-peer-buyer.netlify.app/",
  plans: [
    {
      id: "starter",
      name: "Starter",
      min_seats: 1,
      max_seats: 10,
      base_price_cents: 0,
      features: [],
      seat_pricing: { model: "per_seat", included_seats: 0, per_seat_cents: 800, brackets: null },
    },
    {
      id: "team",
      name: "Team",
      min_seats: 1,
      max_seats: null,
      base_price_cents: 0,
      features: ["sso"],
      seat_pricing: { model: "per_seat", included_seats: 0, per_seat_cents: 1800, brackets: null },
    },
    {
      id: "business",
      name: "Business",
      min_seats: 5,
      max_seats: null,
      base_price_cents: 4900,
      features: ["sso", "audit_log"],
      seat_pricing: { model: "per_seat", included_seats: 0, per_seat_cents: 1400, brackets: null },
    },
  ],
  add_ons: [],
  demo: {
    write_id: "starter",
    write_cents: 700,
    pin_id: "team",
    pin_seats: 12,
    pin_features: ["sso"],
    pin_cents: 21600,
    too_many_id: "starter",
    too_many_seats: 11,
  },
};
