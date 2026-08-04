import { useEffect, useMemo, useState } from "react";
import "./App.css";

type Kind = "followers" | "following";
type CollectionMeta = { count: number; expected: number | null; complete: boolean; capturedAt: string };
type Snapshot = {
  username: string; followers: string[]; following: string[]; capturedAt: string;
  followersMeta?: CollectionMeta; followingMeta?: CollectionMeta;
};
type Baseline = { username: string; usernames: string[]; capturedAt: string };
type Store = { current?: Snapshot; followerBaseline?: Baseline };
type Status = { connected: boolean; ready: boolean; username: string | null; language: string; dialogOpen?: boolean };
type Progress = { count: number; expected: number | null };

const en = {
  eyebrow: "LOCAL EDGE EXTENSION", title: "IgDiffChecker", notReady: "Instagram not ready", refresh: "Refresh",
  openInstagram: "Open Instagram in the active tab, then press Refresh.", openProfile: "Navigate to an Instagram profile page.",
  ready: (name: string) => `Ready to collect @${name}.`, connected: (name: string) => `Connected to @${name}`,
  collectTitle: "Collect account lists", collectHelp: "Visit the profile, then collect both lists. Instagram’s dialog opens and scrolls automatically.",
  followers: "Followers", following: "Following", collectFollowers: "Collect followers", collectFollowing: "Collect following",
  collecting: (kind: string) => `Collecting ${kind}… keep the Instagram tab open.`, found: "found", of: "of", cancel: "Cancel collection",
  saved: (count: number, kind: string, name: string) => `Saved ${count} ${kind} for @${name}.`, incomplete: "The saved list may be incomplete. Retry before trusting comparisons.",
  notBack: "Not following back", unfollowers: "Unfollowers", notBackTab: "Not back", fans: "Fans",
  filter: "Filter usernames…", noAccounts: "No accounts in this list.", collectBoth: "Collect both lists to see results.",
  export: "Export JSON", clear: "Clear data", updated: "Updated", clearConfirm: "Delete all saved snapshots from this extension?", cleared: "Local snapshots deleted.",
  incompleteLists: "One or both lists are incomplete. Comparison results may be inaccurate.",
  noHistory: "Unfollowers appear after two complete follower collections.", complete: "Complete", partial: "Partial",
  openManually: "Instagram blocked automatic opening. Click the followers/following number on the profile yourself, leave the list open, and press Collect again.",
  cancelled: "Collection cancelled.", layoutChanged: "The list could not be read. Reload Instagram and try again.",
};

const sv: typeof en = {
  eyebrow: "LOKALT EDGE-TILLÄGG", title: "IgDiffChecker", notReady: "Instagram är inte redo", refresh: "Uppdatera",
  openInstagram: "Öppna Instagram i den aktiva fliken och tryck sedan på Uppdatera.", openProfile: "Gå till en Instagram-profil.",
  ready: (name) => `Redo att samla in @${name}.`, connected: (name) => `Ansluten till @${name}`,
  collectTitle: "Samla in kontolistor", collectHelp: "Besök profilen och samla in båda listorna. Instagrams dialog öppnas och skrollas automatiskt.",
  followers: "Följare", following: "Följer", collectFollowers: "Samla följare", collectFollowing: "Samla följer",
  collecting: (kind) => `Samlar in ${kind.toLowerCase()}… håll Instagram-fliken öppen.`, found: "hittade", of: "av", cancel: "Avbryt insamling",
  saved: (count, kind, name) => `Sparade ${count} ${kind.toLowerCase()} för @${name}.`, incomplete: "Den sparade listan kan vara ofullständig. Försök igen innan du litar på jämförelsen.",
  notBack: "Följer inte tillbaka", unfollowers: "Avföljare", notBackTab: "Inte tillbaka", fans: "Fans",
  filter: "Filtrera användarnamn…", noAccounts: "Inga konton i denna lista.", collectBoth: "Samla in båda listorna för att se resultat.",
  export: "Exportera JSON", clear: "Rensa data", updated: "Uppdaterad", clearConfirm: "Ta bort alla sparade ögonblicksbilder från tillägget?", cleared: "Lokala ögonblicksbilder raderade.",
  incompleteLists: "En eller båda listorna är ofullständiga. Jämförelseresultatet kan vara felaktigt.",
  noHistory: "Avföljare visas efter två kompletta insamlingar av följare.", complete: "Komplett", partial: "Ofullständig",
  openManually: "Instagram blockerade automatisk öppning. Klicka själv på antalet följare/följer på profilen, låt listan vara öppen och tryck sedan på Samla igen.",
  cancelled: "Insamlingen avbröts.", layoutChanged: "Listan kunde inte läsas. Uppdatera Instagram och försök igen.",
};

const copyFor = (language: string) => language.toLowerCase().startsWith("sv") ? sv : en;
const emptyStatus: Status = { connected: false, ready: false, username: null, language: "en" };

function difference(left: string[], right: string[]) {
  const other = new Set(right.map((name) => name.toLowerCase()));
  return left.filter((name) => !other.has(name.toLowerCase()));
}

function App() {
  const [status, setStatus] = useState<Status>(emptyStatus);
  const [store, setStore] = useState<Store>({});
  const [busy, setBusy] = useState<Kind | null>(null);
  const [progress, setProgress] = useState<Progress>({ count: 0, expected: null });
  const [notice, setNotice] = useState(en.openInstagram);
  const [view, setView] = useState<"notBack" | "fans" | "unfollowers">("notBack");
  const [query, setQuery] = useState("");
  const [collectorTabId, setCollectorTabId] = useState<number | null>(null);
  const t = copyFor(status.language);

  async function activeTab() {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  async function refreshStatus() {
    try {
      const tab = await activeTab();
      if (!tab?.id || !tab.url?.includes("instagram.com")) throw new Error();
      const result = await browser.tabs.sendMessage(tab.id, { type: "IG_STATUS" }) as Status;
      const nextT = copyFor(result.language);
      setStatus(result);
      setNotice(result.ready ? nextT.ready(result.username ?? "") : nextT.openProfile);
    } catch {
      setStatus(emptyStatus);
      setNotice(en.openInstagram);
    }
  }

  useEffect(() => {
    browser.storage.local.get("igComparison").then((data) => setStore((data.igComparison as Store | undefined) ?? {}));
    refreshStatus();
    const listener = (message: { type?: string; count?: number; expected?: number | null }) => {
      if (message.type === "IG_PROGRESS") setProgress({ count: message.count ?? 0, expected: message.expected ?? null });
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

  async function collect(kind: Kind) {
    setBusy(kind);
    setProgress({ count: 0, expected: null });
    setNotice(t.collecting(kind === "followers" ? t.followers : t.following));
    try {
      const sourceTab = await activeTab();
      if (!sourceTab?.id || !sourceTab.url?.includes("instagram.com")) throw new Error(t.openInstagram);
      setCollectorTabId(sourceTab.id);
      const result = await browser.tabs.sendMessage(sourceTab.id, { type: "IG_COLLECT", kind }) as {
        ok: boolean; username?: string; usernames?: string[]; expected?: number | null; complete?: boolean; error?: string;
      };
      if (!result.ok || !result.username || !result.usernames) throw new Error(result.error ?? "Collection failed.");

      const now = new Date().toISOString();
      const accountChanged = Boolean(store.current?.username && store.current.username.toLowerCase() !== result.username.toLowerCase());
      const base: Snapshot = accountChanged || !store.current
        ? { username: result.username, followers: [], following: [], capturedAt: now }
        : store.current;
      const meta: CollectionMeta = { count: result.usernames.length, expected: result.expected ?? null, complete: result.complete === true, capturedAt: now };
      const nextSnapshot: Snapshot = { ...base, [kind]: result.usernames, [`${kind}Meta`]: meta, username: result.username, capturedAt: now };

      let followerBaseline = accountChanged ? undefined : store.followerBaseline;
      if (kind === "followers" && base.followersMeta?.complete && base.followers.length) {
        followerBaseline = { username: base.username, usernames: base.followers, capturedAt: base.followersMeta.capturedAt };
      }
      const nextStore: Store = { current: nextSnapshot, followerBaseline };
      await browser.storage.local.set({ igComparison: nextStore });
      setStore(nextStore);
      setNotice(`${t.saved(result.usernames.length, kind === "followers" ? t.followers : t.following, result.username)}${meta.complete ? "" : ` ${t.incomplete}`}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("OPEN_LIST_MANUALLY") || message.includes("did not open")) setNotice(t.openManually);
      else if (message.toLowerCase().includes("cancel")) setNotice(t.cancelled);
      else if (message.includes("No usernames") || message.includes("changed its page layout")) setNotice(t.layoutChanged);
      else setNotice(message);
    } finally {
      setCollectorTabId(null);
      setBusy(null);
    }
  }

  async function cancel() {
    if (collectorTabId !== null) await browser.tabs.sendMessage(collectorTabId, { type: "IG_CANCEL" }).catch(() => {});
  }

  const current = store.current;
  const hasBothCollections = Boolean(current?.followersMeta && current?.followingMeta);
  const comparisonsComplete = Boolean(current?.followersMeta?.complete && current?.followingMeta?.complete);
  const hasUnfollowerHistory = Boolean(current?.followersMeta?.complete && store.followerBaseline?.username.toLowerCase() === current.username.toLowerCase());
  const lists = useMemo(() => ({
    notBack: hasBothCollections ? difference(current?.following ?? [], current?.followers ?? []) : [],
    fans: hasBothCollections ? difference(current?.followers ?? [], current?.following ?? []) : [],
    unfollowers: hasUnfollowerHistory ? difference(store.followerBaseline?.usernames ?? [], current?.followers ?? []) : [],
  }), [current, store.followerBaseline, hasBothCollections, hasUnfollowerHistory]);
  const displayed = lists[view].filter((name) => name.toLowerCase().includes(query.toLowerCase()));

  function exportData() {
    if (!current) return;
    const blob = new Blob([JSON.stringify({ ...current, followerBaseline: store.followerBaseline, comparisons: lists }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url;
    anchor.download = `instagram-comparison-${current.username}-${current.capturedAt.slice(0, 10)}.json`;
    anchor.click(); URL.revokeObjectURL(url);
  }

  async function reset() {
    if (!confirm(t.clearConfirm)) return;
    await browser.storage.local.remove("igComparison"); setStore({}); setNotice(t.cleared);
  }

  const progressText = busy && progress.count
    ? `${notice} ${progress.count} ${t.found}${progress.expected !== null ? ` ${t.of} ${progress.expected}` : ""}.`
    : notice;

  return (
    <main className="app" lang={status.language}>
      <header className="hero"><span className="logo">IG</span><div><p className="eyebrow">{t.eyebrow}</p><h1>{t.title}</h1></div></header>
      <section className="card connection">
        <div><span className={`dot ${status.ready ? "online" : ""}`} /><strong>{status.ready ? t.connected(status.username ?? "") : t.notReady}</strong></div>
        <button className="quiet compact" onClick={refreshStatus} disabled={Boolean(busy)}>{t.refresh}</button>
        <p className="notice">{progressText}</p>
      </section>

      <section className="card">
        <h2>{t.collectTitle}</h2><p className="muted">{t.collectHelp}</p>
        <div className="actions">
          <button onClick={() => collect("followers")} disabled={!status.ready || Boolean(busy)}>{busy === "followers" ? `${progress.count || "…"} ${t.found}` : t.collectFollowers}</button>
          <button onClick={() => collect("following")} disabled={!status.ready || Boolean(busy)}>{busy === "following" ? `${progress.count || "…"} ${t.found}` : t.collectFollowing}</button>
        </div>
        {busy && <button className="quiet danger" onClick={cancel}>{t.cancel}</button>}
      </section>

      <section className="stats">
        <div><span>{t.followers}</span><strong>{current?.followersMeta ? current.followers.length : "—"}</strong>{current?.followersMeta && <small className={current.followersMeta.complete ? "verified" : "partial"}>{current.followersMeta.complete ? t.complete : t.partial}</small>}</div>
        <div><span>{t.following}</span><strong>{current?.followingMeta ? current.following.length : "—"}</strong>{current?.followingMeta && <small className={current.followingMeta.complete ? "verified" : "partial"}>{current.followingMeta.complete ? t.complete : t.partial}</small>}</div>
        <div><span>{t.notBack}</span><strong>{hasBothCollections ? lists.notBack.length : "—"}</strong></div>
        <div><span>{t.fans}</span><strong>{hasBothCollections ? lists.fans.length : "—"}</strong></div>
        <div><span>{t.unfollowers}</span><strong>{hasUnfollowerHistory ? lists.unfollowers.length : "—"}</strong></div>
      </section>

      {current && !comparisonsComplete && <p className="warning">{t.incompleteLists}</p>}
      <section className="card results">
        <div className="tabs">
          <button className={view === "notBack" ? "active" : ""} onClick={() => setView("notBack")}><span>{t.notBackTab}</span><b>{hasBothCollections ? lists.notBack.length : "—"}</b></button>
          <button className={view === "fans" ? "active" : ""} onClick={() => setView("fans")}><span>{t.fans}</span><b>{hasBothCollections ? lists.fans.length : "—"}</b></button>
          <button className={view === "unfollowers" ? "active" : ""} onClick={() => setView("unfollowers")}><span>{t.unfollowers}</span><b>{hasUnfollowerHistory ? lists.unfollowers.length : "—"}</b></button>
        </div>
        <input aria-label={t.filter} placeholder={t.filter} value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="user-list">
          {displayed.map((name) => <a key={name} href={`https://www.instagram.com/${name}/`} target="_blank" rel="noreferrer">@{name}<span>↗</span></a>)}
          {!displayed.length && <p className="empty">{view === "unfollowers" && !hasUnfollowerHistory ? t.noHistory : current ? t.noAccounts : t.collectBoth}</p>}
        </div>
      </section>

      <footer><button className="quiet" onClick={exportData} disabled={!current}>{t.export}</button><button className="quiet danger" onClick={reset} disabled={!current}>{t.clear}</button>{current && <small>{t.updated} {new Date(current.capturedAt).toLocaleString(status.language)}</small>}</footer>
    </main>
  );
}

export default App;
