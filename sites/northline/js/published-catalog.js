// Published Northline prices. A live edit on this origin can change a seat price.
// It cannot change plan ids, features, or these citation URLs.

export const published = {
  vendor: {
    id: "northline",
    name: "Northline",
    page_url: "https://price-peer-northline.netlify.app/",
    network_url: "https://price-peer-northline.netlify.app/northline_pricing",
  },
  contact: "hello@northline.invalid",
  comparator_url: "https://price-peer-buyer.netlify.app/",
  plans: [
    {
      id: "free",
      name: "Free",
      min_seats: 1,
      max_seats: 3,
      base_price_cents: 0,
      features: [],
      seat_pricing: { model: "per_seat", included_seats: 3, per_seat_cents: 0, brackets: null },
    },
    {
      id: "plus",
      name: "Plus",
      min_seats: 1,
      max_seats: null,
      base_price_cents: 0,
      features: [],
      seat_pricing: { model: "per_seat", included_seats: 3, per_seat_cents: 1400, brackets: null },
    },
    {
      id: "org",
      name: "Org",
      min_seats: 1,
      max_seats: null,
      base_price_cents: 2000,
      features: ["sso", "audit_log"],
      seat_pricing: { model: "per_seat", included_seats: 0, per_seat_cents: 1100, brackets: null },
    },
  ],
  add_ons: [
    { id: "sso", name: "SSO", billing: "per_seat", price_cents: 500 },
  ],
  demo: {
    write_id: "plus",
    write_cents: 1000,
    pin_id: "org",
    pin_seats: 12,
    pin_features: ["sso"],
    pin_cents: 15200,
    too_many_id: "free",
    too_many_seats: 4,
  },
};
