declare const chrome: any;

export default defineBackground(() => {
  console.log("IgDiffChecker background started.");

  chrome.runtime.onInstalled.addListener(() => {
    console.log("IgDiffChecker installed.");
  });

  chrome.sidePanel
    .setPanelBehavior({
      openPanelOnActionClick: true,
    })
    .catch((error: unknown) => {
      console.error("Could not configure side panel:", error);
    });
});
