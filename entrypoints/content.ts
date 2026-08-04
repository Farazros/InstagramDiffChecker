type CollectionKind = "followers" | "following";

type Request =
  | { type: "IG_STATUS" }
  | { type: "IG_COLLECT"; kind: CollectionKind }
  | { type: "IG_CANCEL" };

let cancelled = false;
let collecting = false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function profileUsername(): string | null {
  const part = location.pathname.split("/").filter(Boolean)[0];
  const reserved = new Set(["accounts", "direct", "explore", "reels", "stories", "p", "reel"]);
  return part && !reserved.has(part.toLowerCase()) ? decodeURIComponent(part) : null;
}

function instagramLanguage() {
  return (document.documentElement.lang || navigator.language || "en").toLowerCase();
}

function status() {
  const username = profileUsername();
  return {
    connected: true,
    username,
    ready: Boolean(username),
    url: location.href,
    language: instagramLanguage(),
    dialogOpen: Boolean(openCollectionDialog()),
  };
}

function normalizedText(element: Element) {
  return (element.textContent ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

const collectionLabels: Record<CollectionKind, string[]> = {
  followers: ["followers", "follower", "följare", "seguidores", "abonnés", "follower:innen", "volgers", "seguaci", "obserwujący", "seguidores(as)"],
  following: ["following", "följer", "siguiendo", "abonnements", "gefolgt", "volgend", "profili seguiti", "obserwowani", "seguindo"],
};

function findCollectionControls(kind: CollectionKind): { controls: HTMLElement[]; countSource: HTMLElement } | null {
  const username = profileUsername();
  if (!username) return null;
  const expectedRoute = `/${username}/${kind}`.toLowerCase();
  const route = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find((link) => {
    try { return new URL(link.href).pathname.replace(/\/$/, "").toLowerCase() === expectedRoute; }
    catch { return false; }
  });
  // Instagram uses different profile containers at narrow popup widths, so
  // match the localized counter text across the page rather than one layout.
  const candidates = [...document.querySelectorAll<HTMLElement>("span, a, button, [role='button'], [role='link']")];
  const labels = candidates.filter((element) => {
    const texts = [normalizedText(element), element.getAttribute("aria-label")?.toLowerCase() ?? ""];
    return texts.some((text) => collectionLabels[kind].some((word) => text === word || text.endsWith(` ${word}`)));
  }).sort((a, b) => normalizedText(a).length - normalizedText(b).length);
  const label = labels.find((element) => /\d/.test(normalizedText(element))) ?? labels[0];
  if (!label && !route) return null;

  const controls: HTMLElement[] = [];
  const add = (element: Element | null) => {
    if (element instanceof HTMLElement && !controls.includes(element)) controls.push(element);
  };
  // Clicking the exact label first matches the behavior that works on the
  // current Instagram UI; the event bubbles to React's actual handler.
  add(label ?? null);
  let parent: Element | null = label?.parentElement ?? null;
  for (let depth = 0; parent && depth < 7; depth += 1, parent = parent.parentElement) {
    if (
      parent.matches("a, button, [role='link'], [role='button']")
      || (parent instanceof HTMLElement && (parent.tabIndex >= 0 || getComputedStyle(parent).cursor === "pointer"))
    ) add(parent);
  }
  add(route ?? null);
  return { controls, countSource: label ?? route! };
}

function parseExpectedCount(control: HTMLElement): number | null {
  const sources = [
    control.getAttribute("aria-label"), control.getAttribute("title"), control.textContent,
    control.parentElement?.getAttribute("aria-label"), control.parentElement?.textContent,
  ].filter((value): value is string => Boolean(value));

  for (const source of sources) {
    const abbreviated = source.match(/(\d+(?:[.,]\d+)?)\s*(k|tn|tusen|m|mn|mil)/i);
    // Abbreviated totals are rounded by Instagram and cannot verify completeness.
    if (abbreviated) continue;
    const plain = source.match(/\d[\d\s.,\u00a0]*/)?.[0].replace(/\D/g, "");
    if (plain) return Number(plain);
  }
  return null;
}

function openCollectionDialog(): HTMLElement | null {
  const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
  return dialogs.find((item) => item.querySelector("a[href]")) ?? dialogs.at(-1) ?? null;
}

async function waitForDialog(attempts = 60): Promise<HTMLElement> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (cancelled) throw new Error("Collection cancelled.");
    const dialog = openCollectionDialog();
    if (dialog) return dialog;
    await sleep(200);
  }
  throw new Error("Instagram did not open the list. Reload the profile and try again.");
}

async function activateCollectionControls(controls: HTMLElement[]): Promise<HTMLElement> {
  const eventOptions: MouseEventInit = { bubbles: true, cancelable: true, view: window };
  for (const control of controls) {
    if (cancelled) throw new Error("Collection cancelled.");
    control.scrollIntoView({ block: "center", inline: "center" });
    control.focus({ preventScroll: true });
    control.click();
    try { return await waitForDialog(8); } catch (error) {
      if (cancelled) throw error;
    }
    control.dispatchEvent(new PointerEvent("pointerdown", eventOptions));
    control.dispatchEvent(new MouseEvent("mousedown", eventOptions));
    control.dispatchEvent(new PointerEvent("pointerup", eventOptions));
    control.dispatchEvent(new MouseEvent("mouseup", eventOptions));
    control.dispatchEvent(new MouseEvent("click", eventOptions));
    try { return await waitForDialog(8); } catch (error) {
      if (cancelled) throw error;
    }
  }
  throw new Error("OPEN_LIST_MANUALLY");
}

function usernamesIn(dialog: HTMLElement): string[] {
  const ignored = new Set(["accounts", "about", "developer", "explore", "reels", "direct", "stories"]);
  const names = new Set<string>();
  dialog.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((anchor) => {
    try {
      const url = new URL(anchor.href, location.origin);
      if (url.origin !== location.origin) return;
      const name = url.pathname.match(/^\/([^/]+)\/$/)?.[1];
      if (name && !ignored.has(name.toLowerCase())) names.add(decodeURIComponent(name));
    } catch { /* Ignore malformed links inserted by the page. */ }
  });
  return [...names];
}

function closeDialog(dialog: HTMLElement) {
  const icon = dialog.querySelector<SVGElement>('svg[aria-label="Close"], svg[aria-label="Stäng"], svg[aria-label="Cerrar"], svg[aria-label="Fermer"]');
  const button = icon?.closest<HTMLElement>('[role="button"], button');
  if (button) button.click();
  else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
}

function scrollContainer(dialog: HTMLElement): HTMLElement {
  const candidates = [dialog, ...dialog.querySelectorAll<HTMLElement>("div")];
  const scrollable = candidates.filter((element) => {
    const overflow = getComputedStyle(element).overflowY;
    return /auto|scroll/.test(overflow) && element.scrollHeight > element.clientHeight + 2;
  });
  return scrollable.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? dialog;
}

async function collect(kind: CollectionKind) {
  if (collecting) throw new Error("Another collection is already running.");
  collecting = true;
  cancelled = false;
  let dialog: HTMLElement | null = null;

  try {
    const username = profileUsername();
    if (!username) throw new Error("Open an Instagram profile page first.");
    const discovery = findCollectionControls(kind);
    if (!discovery) throw new Error(`Could not find the ${kind} control. Reload Instagram and try again.`);
    const expected = parseExpectedCount(discovery.countSource);

    // If the user opened the correct Instagram list manually, collect it as-is.
    // This is also a fallback for Instagram variants that reject synthetic clicks.
    dialog = openCollectionDialog();
    if (!dialog) dialog = await activateCollectionControls(discovery.controls);

    const allNames = new Set<string>();
    let noNewRounds = 0;
    let lastHeight = 0;

    for (let step = 0; step < 2_000; step += 1) {
      if (cancelled) throw new Error("Collection cancelled.");
      const before = allNames.size;
      usernamesIn(dialog).forEach((name) => allNames.add(name));
      const foundNew = allNames.size > before;
      noNewRounds = foundNew ? 0 : noNewRounds + 1;

      if (expected !== null && allNames.size >= expected) break;

      const scroller = scrollContainer(dialog);
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
      const heightStable = scroller.scrollHeight === lastHeight;
      if (atBottom && heightStable && noNewRounds >= 14) break;
      lastHeight = scroller.scrollHeight;

      scroller.scrollTop = scroller.scrollHeight;
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: Math.max(600, scroller.clientHeight), bubbles: true }));
      scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
      browser.runtime.sendMessage({ type: "IG_PROGRESS", kind, count: allNames.size, expected }).catch(() => {});
      await sleep(noNewRounds > 5 ? 900 : 525);
    }

    usernamesIn(dialog).forEach((name) => allNames.add(name));
    // Natural end detection stops scrolling, but only an exact profile total can
    // prove that no accounts are missing.
    const complete = expected !== null && allNames.size >= expected;
    const usernames = [...allNames].sort((a, b) => a.localeCompare(b));
    if (!usernames.length && expected !== 0) throw new Error("No usernames were found. Instagram may have changed its page layout.");
    return { username, kind, usernames, expected, complete };
  } finally {
    if (dialog) closeDialog(dialog);
    collecting = false;
  }
}

export default defineContentScript({
  matches: ["*://*.instagram.com/*"],
  main() {
    browser.runtime.onMessage.addListener((message: Request, _sender, reply) => {
      if (message.type === "IG_STATUS") { reply(status()); return; }
      if (message.type === "IG_CANCEL") { cancelled = true; reply({ ok: true }); return; }
      if (message.type === "IG_COLLECT") {
        collect(message.kind)
          .then((result) => reply({ ok: true, ...result }))
          .catch((error: unknown) => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }));
        return true;
      }
    });
  },
});
