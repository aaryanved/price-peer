// Publisher-owned peer addresses. links.json and the network tools use the same URLs.
// Retarget these origins before a public deploy. See README.

export const VENDORS = [
  {
    id: "lumenboard",
    name: "Lumenboard",
    origin: "https://price-peer-lumenboard.netlify.app",
    network: "lumenboard_pricing",
    blurb: "project boards",
  },
  {
    id: "northline",
    name: "Northline",
    origin: "https://price-peer-northline.netlify.app",
    network: "northline_pricing",
    blurb: "company wiki",
  },
  {
    id: "harborlane",
    name: "Harborlane",
    origin: "https://price-peer-harborlane.netlify.app",
    network: "harborlane_pricing",
    blurb: "support desk",
  },
];

/**
 * The vendor's public page.
 *
 * :param vendor: One entry from VENDORS.
 * :return: The page URL.
 */
export function pageUrl(vendor) {
  return `${vendor.origin}/`;
}

/**
 * The vendor's agent-network URL.
 *
 * :param vendor: One entry from VENDORS.
 * :return: The network URL.
 */
export function networkUrl(vendor) {
  return `${vendor.origin}/${vendor.network}`;
}
