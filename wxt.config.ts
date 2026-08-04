import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],

  manifest: {
    name: "IgDiffChecker",
    description:
      "Compare Instagram followers and following locally in Microsoft Edge.",
    version: "0.1.0",

    permissions: [
      "storage",
      "sidePanel",
      "tabs",
    ],

    action: {
      default_title: "Open IgDiffChecker",
    },
  },
});
