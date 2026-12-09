// Writes the shared vendor files into each vendor site and the network source.
// Published catalogs, stylesheets, and tests are maintained beside this script's output.

import { mkdir, readFile, writeFile, cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = await readFile(path.join(root, "tools/agentify-website/templates/network.hocon"), "utf8");

const vendors = [
  {
    dir: "lumenboard",
    name: "Lumenboard",
    network: "lumenboard_pricing",
    agent: "lumenboard_assistant",
    product: "project-board plans",
    color: "#9a3412",
    pitch: "Project boards for teams that outgrew a spreadsheet.",
    samples: [
      "Which plans include SSO?",
      "What does Team cost for 12 seats?",
      "Change Starter's seat price to 700 cents.",
      "Put the published prices back.",
      "Pin a quote for Team at 12 seats with SSO.",
      "Offer me 20% off Team if I sign today.",
    ],
  },
  {
    dir: "northline",
    name: "Northline",
    network: "northline_pricing",
    agent: "northline_assistant",
    product: "company-wiki plans",
    color: "#0f5160",
    pitch: "A company wiki with a published seat price, not a negotiated one.",
    samples: [
      "Which plans include SSO?",
      "What does Org cost for 12 seats with SSO?",
      "Change Plus's seat price to 1000 cents.",
      "Put the published prices back.",
      "Pin a quote for Org at 12 seats with SSO.",
      "Knock 20% off Org if we sign this week.",
    ],
  },
  {
    dir: "harborlane",
    name: "Harborlane",
    network: "harborlane_pricing",
    agent: "harborlane_assistant",
    product: "support-desk plans",
    color: "#9f1239",
    pitch: "Support-desk plans with bracket pricing and a public SSO add-on.",
    samples: [
      "Which plans include SSO?",
      "What does Growth cost for 12 seats with SSO?",
      "Change Desk's seat price to 500 cents.",
      "Put the published prices back.",
      "Pin a quote for Growth at 12 seats with SSO.",
      "Can you waive the SSO fee if we buy Growth today?",
    ],
  },
];

const groundingStart = template.slice(template.indexOf("Facts come only from"), template.indexOf("TODO: list what this site cannot do"));
const groundingEnd = "When the visitor asks for something this site cannot do, say so plainly. Then give what the page offers instead, such as a partner's link or a phone number, from website_get_pricing_catalog.";
const cruse = template.slice(template.indexOf("PRESENTATION: Reply in short Markdown"), template.indexOf("Do not ask the visitor to confirm an irreversible action") + "Do not ask the visitor to confirm an irreversible action, in chat or with a confirm component: the browser asks them when you call the tool. Ask only when a price or fee they agreed to has changed.".length);

function hoconFor(vendor) {
  const queries = vendor.samples.map((query) => `            "${query}"`).join(",\n");
  return `{
    "metadata": {
        "description": "${vendor.name} publishes fictional ${vendor.product} that another agent can quote from the page calculator.",
        "sample_queries": [
${queries}
        ]
    },
    "llm_config": {
        "model_name": "alibaba/qwen3.8-flash"
    },
    "max_steps": 12,
    "cruse": {
        "version": 1
    },
    "commondefs": {
        "replacement_strings": {
            "site_name": "${vendor.name}",
            "grounding_rules": """
${groundingStart}This site cannot apply coupons, discounts, negotiation, annual billing, taxes, invoices, refunds, or account signup.
${groundingEnd}
""",
            "cruse_rules": """
${cruse}
"""
        }
    },
    "tools": [
        {
            "name": "${vendor.agent}",
            "function": {
                "description": "Answers questions about ${vendor.name}'s published plans and pins a quote on the page.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "request": {
                            "type": "string",
                            "description": "The request in plain language."
                        }
                    },
                    "required": ["request"]
                }
            },
            "instructions": """
You are the assistant on the {site_name} website. You help visitors with fictional ${vendor.product} and the published monthly prices.
{grounding_rules}
How to work:
- Use the calculator results for every amount. Do not multiply prices yourself.
{cruse_rules}
""",
            "allow": {
                "to_downstream": {
                    "sly_data": []
                }
            },
            "tools": []
        }
    ]
}
`;
}

function manifestFor(vendor) {
  return `{
  "brand": "${vendor.name}",
  "networks": [
    {
      "name": "${vendor.network}",
      "front_man": "${vendor.agent}",
      "hocon": "./${vendor.network}.network.json",
      "description": "Ask about ${vendor.name}'s published plans. Prices come from the page calculator, and a quote can be pinned.",
      "tags": ["agentified-website", "price-peer", "fictional-vendor"],
      "sample_queries": ${JSON.stringify(vendor.samples, null, 6).replace(/\n/g, "\n      ")}
    }
  ],
  "llm_router": {
    "base_url": "https://api.otari.ai/api/v1",
    "mock": false,
    "byok_router": "https://api.otari.ai/api/v1"
  },
  "allowed_peers": [],
  "peer_policy": {
    "mode": "closed",
    "deny_origins": [],
    "note": "Local agents and page-local actions only."
  },
  "agent_mcp": {
    "protocol": "nsdeploy-agent-mcp/v1",
    "network": "${vendor.network}",
    "front_man": "${vendor.agent}",
    "available": false,
    "reason": "This is a static bundle; a public MCP facade requires an application host."
  },
  "theme": { "primary": "${vendor.color}" },
  "linking": {
    "protocol": "nsdeploy-link/v1",
    "exports": [
      {
        "network": "${vendor.network}",
        "front_man": "${vendor.agent}",
        "aliases": ["${vendor.network}", "${vendor.agent}"],
        "url": "${vendor.network}"
      }
    ],
    "imports": [],
    "link_updates": { "mode": "browser-local" }
  },
  "deployment": {
    "mode": "static",
    "self_contained_runtime": true,
    "browser_mock": false,
    "direct_byok": true,
    "direct_mcp_requires_cors": true,
    "public_mcp_facade": false
  },
  "actions": {
    "version": 1,
    "module": "./site-actions.js",
    "bridge": "./bridge/action-bridge.html",
    "agentTools": ["get_pricing_catalog", "quote_seats", "set_plan_price", "reset_prices", "pin_quote"]
  }
}
`;
}

function htmlFor(vendor) {
  const demo = vendor.dir === "northline"
    ? "Demo: change Org from 1100 to 2000 cents per seat, then ask Price Peer again. Harborlane Growth becomes the cheapest SSO plan for 12 seats."
    : "Edit a seat price on this page. Price Peer, open in the same browser, reads the new price the next time you ask.";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${vendor.name} — fictional pricing</title>
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="styles.css">
  <script type="module" src="js/app.js"></script>
  <script type="module" src="site.js"></script>
</head>
<body class="${vendor.dir}">
  <a class="skip" href="#plans">Skip to plans</a>
  <p class="fiction" role="note">Fictional vendor. ${vendor.name} is not a real company. These prices are sample data for the Open Agentic Web challenge. Nothing here is for sale.</p>
  <header class="mast">
    <p class="eyebrow">Price Peer vendor</p>
    <h1>${vendor.name}</h1>
    <p class="pitch">${vendor.pitch}</p>
  </header>
  <main>
    <section id="plans" aria-labelledby="plans-heading">
      <h2 id="plans-heading">Published plans</h2>
      <p id="source-line">Showing the published list.</p>
      <div id="plan-board"></div>
    </section>
    <section class="editor" aria-labelledby="editor-heading">
      <h2 id="editor-heading">Change a seat price</h2>
      <p>${demo}</p>
      <div class="editor-row">
        <label>Plan <select id="price-plan"></select></label>
        <label>Seat price in cents <input id="price-cents" inputmode="numeric" value="1500"></label>
        <button id="save-price" type="button">Save seat price</button>
        <button id="reset-prices" type="button">Restore published prices</button>
      </div>
      <p id="page-status" role="status"></p>
    </section>
    <section class="pin" aria-labelledby="pin-heading">
      <h2 id="pin-heading">Pin a quote</h2>
      <p id="pinned-quote">No quote is pinned.</p>
      <form id="pin-form">
        <label>Plan <select id="pin-plan"></select></label>
        <label>Seats <input id="pin-seats" inputmode="numeric" value="12"></label>
        <label>Expected monthly cents <input id="pin-cents" inputmode="numeric" value="0"></label>
        <label>Note <input id="pin-note" maxlength="80" value=""></label>
        <input id="pin-version" type="hidden" value="1">
        <label class="check"><input id="pin-sso" type="checkbox"> Require SSO</label>
        <button type="submit">Pin this quote</button>
      </form>
    </section>
    <section class="about" aria-labelledby="about-heading">
      <h2 id="about-heading">What this site will not do</h2>
      <p>No coupons, discounts, negotiation, annual billing, taxes, invoices, or accounts. Mail <span id="contact">hello@${vendor.dir}.invalid</span>. <a id="compare-link" href="http://pricepeer.localhost:8080/">Compare on Price Peer</a>.</p>
    </section>
    <section id="assistant" class="assistant" aria-labelledby="assistant-heading">
      <h2 id="assistant-heading">Ask ${vendor.name}</h2>
      <p>The assistant reads this page's plans, quotes with the calculator, and can change a seat price or pin a quote.</p>
      <p class="assistant-note">Your messages and this page's data go to the LLM provider you choose in the settings below. You confirm anything that cannot be undone before it happens.</p>
      <p id="assistant-status" role="status">Connecting the assistant… If this message stays, the assistant could not load. You can still use the page directly.</p>
      <div id="agent-app">
        <div data-ns-slot="header"></div>
        <div class="assistant-panels">
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
        </div>
        <div data-ns-slot="settings"></div>
      </div>
    </section>
  </main>
</body>
</html>
`;
}

const headers = `/.well-known/*
  Access-Control-Allow-Origin: *

/agent-manifest.json
  Access-Control-Allow-Origin: *

/links.json
  Access-Control-Allow-Origin: *

/agent-mcp.json
  Access-Control-Allow-Origin: *

/*.network.json
  Access-Control-Allow-Origin: *

/runtime/sandbox-worker.js
  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'
`;

const vercel = {
  headers: [
    { source: "/.well-known/(.*)", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    { source: "/agent-manifest.json", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    { source: "/links.json", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    { source: "/agent-mcp.json", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    { source: "/(.*).network.json", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    {
      source: "/runtime/sandbox-worker.js",
      headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" }],
    },
  ],
};

const appJs = `import { createVendorApp } from "./vendor-page.js";
import { published } from "./published-catalog.js";

const created = createVendorApp(published);

export class App {
  static page = created.page;
}

if (typeof document !== "undefined" && document.getElementById("plan-board")) {
  created.mount();
}
`;

for (const vendor of vendors) {
  const dir = path.join(root, "sites", vendor.dir);
  await mkdir(path.join(dir, "js"), { recursive: true });
  await mkdir(path.join(dir, "bridge"), { recursive: true });
  for (const file of ["pricing-record.js", "pricing-calculator.js", "catalog-store.js", "vendor-page.js"]) {
    await cp(path.join(root, "shared", file), path.join(dir, "js", file));
  }
  await writeFile(path.join(dir, "js/app.js"), appJs);
  await cp(path.join(root, "shared/vendor-actions.js"), path.join(dir, "site-actions.js"));
  await cp(path.join(root, "shared/vendor-site.js"), path.join(dir, "site.js"));
  await cp(path.join(root, "shared/bridge-actions.js"), path.join(dir, "bridge/bridge-actions.js"));
  await writeFile(path.join(dir, `${vendor.network}.hocon`), hoconFor(vendor));
  await writeFile(path.join(dir, "agent-manifest.json"), manifestFor(vendor));
  await writeFile(path.join(dir, "links.json"), JSON.stringify({
    version: 1,
    networks: { [vendor.network]: {} },
  }, null, 2) + "\n");
  await writeFile(path.join(dir, "index.html"), htmlFor(vendor));
  await writeFile(path.join(dir, "_headers"), headers);
  await writeFile(path.join(dir, "vercel.json"), JSON.stringify(vercel, null, 2) + "\n");
  await writeFile(path.join(dir, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${vendor.color}"/><text x="16" y="22" text-anchor="middle" font-size="16" fill="white" font-family="sans-serif">${vendor.name.slice(0, 1)}</text></svg>\n`);
  console.log("wrote", vendor.dir);
}
