import { createVendorApp } from "./vendor-page.js";
import { published } from "./published-catalog.js";

const created = createVendorApp(published);

export class App {
  static page = created.page;
}

if (typeof document !== "undefined" && document.getElementById("plan-board")) {
  created.mount();
}
