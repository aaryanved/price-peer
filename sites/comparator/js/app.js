import { createBuyerApp } from "./buyer-page.js";

const created = createBuyerApp();

export class App {
  static page = created.page;
}

if (typeof document !== "undefined" && document.getElementById("ranking")) {
  created.mount();
}
