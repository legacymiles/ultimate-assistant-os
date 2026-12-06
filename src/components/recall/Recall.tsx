"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import {
  createFolder,
  deleteFolder,
  folderDeleteImpact,
  migrateRecords,
  getData,
  isLocal,
  moveFolder,
  updateFolder,
} from "@/lib/recall/store";
import type { Folder, Item, ProfileKind, ProfileRole, RecallData } from "@/lib/recall/types";
import { ALL, FolderTree, UNFILED } from "./FolderTree";
import { CaptureModal } from "./CaptureModal";
import { ItemDetailModal } from "./ItemDetailModal";
import { AgentChat } from "./AgentChat";
import { FolderWorkspace } from "./FolderWorkspace";
import { SearchResults } from "./SearchResults";
import { FolderDialog, type FolderDraft } from "./FolderDialog";
import { MoveFolderDialog } from "./MoveFolderDialog";
import { DriveBackupCard } from "./DriveBackupCard";
import { FolderHome } from "./FolderHome";
import { SecurityDialog } from "./SecurityDialog";
import { ListsBoard } from "./lists/ListsBoard";
import { PhotosBoard } from "./photos/PhotosBoard";
import { CalendarBoard } from "./calendar/CalendarBoard";
import { ProfilesApp } from "../profiles/ProfilesApp";
import { ProfileView } from "./ProfileView";
import { ProfileWizard } from "./ProfileWizard";
import { MemoryBoard } from "./MemoryBoard";
import { ensurePhotosRoot } from "@/lib/recall/store";
import { pruneOrphans } from "@/lib/recall/files";
import { getQueue } from "@/lib/recall/photos/store";
import { referencedFileIds } from "@/lib/recall/referencedFiles";
import { KEY as RECALL_KEY, SYNC_REPAIR_FLAG, mergeRecallData } from "@/lib/recall/store";
import { useRemotePull } from "@/lib/sync/useSync";

// ---------------------------------------------------------------------------
// Dashboard — shell.
// One search box over everything, a breadcrumb, and the folder workspace.
// The folder tree still exists but it is a toggle, not permanent furniture:
// sub-folders live as tiles inside the folder they belong to, so the page stays
// minimal however deep the structure goes.
// ---------------------------------------------------------------------------

const HOME_TABS = [
  { id: "folders" as const, label: "Folders", icon: Icon.Folder },
  { id: "profiles" as const, label: "Profiles", icon: Icon.Users },
  { id: "memory" as const, label: "Memory", icon: Icon.Network },
  { id: "photos" as const, label: "Photos", icon: Icon.Image },
  { id: "calendar" as const, label: "Calendar", icon: Icon.Calendar },
  { id: "lists" as const, label: "Lists", icon: Icon.ListChecks },
];

export type HomeTab = (typeof HOME_TABS)[number]["id"];

interface RecallProps {
  /**
   * Set when Dashboard is mounted inside Jarvis. Jarvis's rail owns the choice
   * of Folders / Profiles / Memory / Photos / Calendar / Lists, so the home tab switch and the Hub
   * link disappear and this prop decides which half is showing.
   */
  section?: HomeTab;
  /** Asks the host to switch section (e.g. the Photos tile on the folder grid). */
  onSection?: (section: HomeTab) => void;
}

/** Create a new folder under `parentId`, or edit an existing one. */
type FolderDialogState =
  | { mode: "create"; parentId: string | null }
  | { mode: "edit"; folder: Folder };

export function Recall({ section, onSection }: RecallProps = {}) {
  const embedded = section !== undefined;
  const [data, setData] = useState<RecallData>({ folders: [], items: [], profiles: [] });
  const [ready, setReady] = useState(false);
  /** null = the home grid; UNFILED = loose items; otherwise a folder id. */
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<Item | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  const [askQuestion, setAskQuestion] = useState<string | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  /**
   * On a wide screen the folder tree is a docked left panel (Folders "Richer
   * cards", picked Nov 25 2026); on a phone it stays the drawer above. The
   * docked choice is remembered on this device.
   */
  const [wide, setWide] = useState(false);
  const [treeDocked, setTreeDocked] = useState(true);
  /** Text from the Ask bar, sent to the agent as typed. */
  const [agentSay, setAgentSay] = useState<string | null>(null);
  const [askDraft, setAskDraft] = useState("");
  const askRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<FolderDialogState | null>(null);
  const [movingFolder, setMovingFolder] = useState<Folder | null>(null);
  /** True when Dashboard requires a password, so signing out is meaningful. */
  const [gated, setGated] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  /**
   * The home page has two halves. Folders hold what you keep; Lists holds what
   * the household is doing this week. Only the home view is tabbed — opening a
   * folder or searching leaves the switch behind, because neither means
   * anything on the Lists side.
   */
  const [ownTab, setOwnTab] = useState<HomeTab>("folders");
  const homeTab = section ?? ownTab;
  const setHomeTab = (t: HomeTab) => (embedded ? onSection?.(t) : setOwnTab(t));
  /** A profile is a third kind of page: the card, not a folder workspace. */
  const [profileId, setProfileId] = useState<string | null>(null);
  const [profileWizard, setProfileWizard] = useState<{
    kind?: ProfileKind;
    role?: ProfileRole;
  } | null>(null);
  /**
   * The calendar, the people list and the folder tree are three separate
   * stores. When the assistant writes to one of the other two, bumping its
   * nonce remounts that board so it re-reads instead of showing stale data.
   */
  const [calendarNonce, setCalendarNonce] = useState(0);
  const [photosNonce, setPhotosNonce] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  /**
   * The one bar on the Photos tab (owner, Dec 6 2026). Photos used to carry
   * four places to type; it now carries one, and the shell's own search field
   * steps aside for it rather than competing with it.
   */
  const photosBarRef = useRef<HTMLInputElement>(null);
  /** The shell search, reopened from the small button Photos leaves behind. */
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    // Read only. Anything that writes (migration, the Photos root) waits for
    // the remote pull below: a write here stamped this device as newest and
    // pushed its copy over the account's folders before they were pulled.
    const fresh = getData();
    setData(fresh);
    setReady(true);
    // Sweep blobs whose owner was deleted some other way (agent, folder purge).
    // Photos still waiting in the review queue own their blobs too: counting
    // only items deleted the image of every queued photo on each page load.
    void pruneOrphans(referencedFileIds(fresh.items, getQueue())).catch(() => {
      /* IndexedDB unavailable — nothing to sweep */
    });
  }, []);

  // Folders and items captured on another device land in localStorage first,
  // then here. migrateRecords runs again so anything pulled down in an older
  // shape is folded forward before it is read.
  // The Photos root is created here too, after settling, so it lands in the
  // account's real tree instead of seeding a fresh device with one of its own.
  // The merge repairs devices that drifted apart under the old write-on-load.
  useRemotePull(
    RECALL_KEY,
    () => {
      migrateRecords();
      ensurePhotosRoot();
      setData(getData());
    },
    { flag: SYNC_REPAIR_FLAG, merge: mergeRecallData },
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    try {
      setTreeDocked(localStorage.getItem("recall:tree-docked") !== "0");
    } catch {
      /* storage blocked: docked by default */
    }
    return () => mq.removeEventListener("change", sync);
  }, []);

  const toggleTree = () => {
    if (!wide) return setTreeOpen((v) => !v);
    setTreeDocked((v) => {
      try {
        localStorage.setItem("recall:tree-docked", v ? "0" : "1");
      } catch {
        /* the choice lasts for this visit */
      }
      return !v;
    });
  };
  const docked = wide && treeDocked;

  useEffect(() => {
    fetch("/api/recall-unlock")
      .then((r) => r.json())
      .then((d: { gated?: boolean }) => setGated(Boolean(d.gated)))
      .catch(() => setGated(false));
  }, []);

  async function signOut() {
    await fetch("/api/recall-unlock", { method: "DELETE" });
    window.location.href = "/recall-unlock";
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        // On Photos the one bar IS the front door, so ⌘K lands there.
        const to = photosBarRef.current ?? searchRef.current;
        to?.focus();
        if (to === searchRef.current) searchRef.current?.select();
      }
      // ⌘J — the Ask bar when it is on screen, else the chat itself.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        if (askRef.current) askRef.current.focus();
        else setAgentOpen(true);
      }
      if (e.key === "Escape" && document.activeElement === searchRef.current) {
        setQuery("");
        searchRef.current?.blur();
        // On Photos the field folds back into its button, so Escape leaves
        // the screen as it was before the search instead of half-open.
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Leaving Photos folds its search field back into the button it came from.
  useEffect(() => {
    if (homeTab !== "photos") setSearchOpen(false);
  }, [homeTab]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const navigate = useCallback((id: string | null) => {
    setFolderId(id);
    setProfileId(null);
    setQuery("");
    setTreeOpen(false);
    if (embedded) onSection?.("folders");
    window.scrollTo({ top: 0 });
  }, [embedded, onSection]);

  const openProfile = useCallback((id: string) => {
    setProfileId(id);
    setFolderId(null);
    setQuery("");
    setTreeOpen(false);
    setHomeTab("profiles");
    window.scrollTo({ top: 0 });
  }, [embedded, onSection]);

  const existingTags = useMemo(() => {
    const set = new Set<string>();
    for (const it of data.items) for (const t of it.tags) set.add(t);
    return [...set];
  }, [data]);

  const toggleTag = (t: string) =>
    setActiveTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  function handleNewFolder(parentId: string | null) {
    setFolderDialog({ mode: "create", parentId });
  }

  function handleEditFolder(folder: Folder) {
    setFolderDialog({ mode: "edit", folder });
  }

  function submitFolder(draft: FolderDraft) {
    if (!folderDialog) return;
    if (folderDialog.mode === "create") {
      setData(createFolder(draft, folderDialog.parentId).data);
      setToast("Folder created");
    } else {
      setData(updateFolder(folderDialog.folder.id, draft));
      setToast("Folder updated");
    }
  }

  function handleMoveFolder(folder: Folder) {
    setMovingFolder(folder);
  }

  function submitMove(parentId: string | null) {
    if (!movingFolder) return;
    setData(moveFolder(movingFolder.id, parentId));
    setToast("Folder moved");
  }

  function handleDeleteFolder(folder: Folder) {
    const { subfolders, items } = folderDeleteImpact(data, folder.id);
    const inside = [
      subfolders && `${subfolders} subfolder${subfolders === 1 ? "" : "s"}`,
      items && `${items} item${items === 1 ? "" : "s"}`,
    ].filter(Boolean);
    const msg = inside.length
      ? `Delete “${folder.name}” and everything inside it (${inside.join(" and ")})? This can’t be undone.`
      : `Delete “${folder.name}”?`;
    if (!window.confirm(msg)) return;
    setData(deleteFolder(folder.id));
    if (folderId === folder.id) setFolderId(folder.parentId);
    setToast("Folder deleted");
  }

  const searching = query.trim().length > 0;
  /** The Ask bar shows wherever folders are on screen. */
  const showAskBar = ready && !searching && homeTab === "folders" && !profileId;
  /**
   * Photos is on screen, so the shell's search field folds into a button and
   * the floating launcher stays down: the one bar under the Photos heading is
   * the only place to type while this tab is open.
   */
  const onPhotos = ready && !searching && homeTab === "photos" && !profileId && folderId === null;
  const photosCollapsed = onPhotos && !searchOpen;
  const activeProfile =
    profileId && homeTab === "profiles"
      ? data.profiles.find((p) => p.id === profileId) ?? null
      : null;

  return (
    <div className={embedded ? "flex flex-col" : "flex min-h-dvh flex-col"}>
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-panel/95 backdrop-blur">
        <div className={"mx-auto flex w-full items-center gap-2 px-3 py-2.5 sm:px-5 " + (docked ? "max-w-[1400px]" : "max-w-5xl")}>
          {!embedded && (
            <Link
              href="/" data-back
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink"
              aria-label="Back"
            >
              <Icon.ArrowLeft width={14} height={14} />
              <span className="hidden sm:inline">Back</span>
            </Link>
          )}

          <button
            onClick={toggleTree}
            aria-label="Toggle folder tree"
            title="Folder tree"
            className={
              "rounded-lg border p-1.5 transition " +
              ((wide ? treeDocked : treeOpen)
                ? "border-brand/50 bg-brand/10 text-brand"
                : "border-line text-ink-muted hover:text-ink")
            }
          >
            <Icon.Sidebar width={15} height={15} />
          </button>

          {!embedded && (
            <span className="ml-0.5 hidden items-center gap-1.5 text-sm font-semibold text-ink sm:flex">
              <Icon.Sparkles width={16} height={16} className="text-brand" /> Dashboard
            </span>
          )}
          {isLocal() && (
            <span className="hidden rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand lg:inline">
              Local
            </span>
          )}

          {/* One search box over everything — except on Photos, where the one
              bar under the heading is the front door and this would be the
              second place to type on the same screen. It stays one click
              away, because "search everything" still reaches notes, logins
              and websites that the photo bar does not. */}
          {photosCollapsed ? (
            <div className="ml-1 flex min-w-0 flex-1 items-center justify-end gap-2">
              <button
                onClick={() => {
                  setSearchOpen(true);
                  setTimeout(() => searchRef.current?.focus(), 0);
                }}
                title="Search everything — profiles, notes, files, logins, websites"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-faint transition hover:text-ink"
              >
                <Icon.Search width={13} height={13} />
                <span className="hidden sm:inline">Search</span>
              </button>
            </div>
          ) : (
          <div className="relative ml-1 min-w-0 flex-1">
            <Icon.Search
              width={15}
              height={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search everything — profiles, notes, files, logins, websites…  (⌘K)"
              className="w-full rounded-xl border border-line bg-canvas py-2 pl-9 pr-8 text-[13px] text-ink outline-none placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/25"
            />
            {searching && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-faint hover:text-ink"
              >
                <Icon.Close width={13} height={13} />
              </button>
            )}
          </div>
          )}

          {/* Drive backup as a quiet status chip; the full card opens under it. */}
          <DriveBackupCard data={data} onToast={setToast} onStoreChanged={() => setData(getData())} variant="chip" />

          <button
            onClick={() => setSecurityOpen(true)}
            title="Security — app password and saved passwords"
            aria-label="Security settings"
            className="shrink-0 rounded-lg border border-line p-1.5 text-ink-muted transition hover:text-ink"
          >
            <Icon.Shield width={15} height={15} />
          </button>

          {gated && (
            <button
              onClick={() => void signOut()}
              title="Sign out of Dashboard"
              aria-label="Sign out of Dashboard"
              className="shrink-0 rounded-lg border border-line p-1.5 text-ink-muted transition hover:border-red-500/40 hover:text-red-400"
            >
              <Icon.ArrowRight width={15} height={15} />
            </button>
          )}

          <button
            onClick={() => setCaptureOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-[13px] font-semibold text-white transition hover:bg-brand-2"
            title="Capture anything — Dashboard files and tags it for you"
          >
            <Icon.Plus width={15} height={15} />
            <span className="hidden sm:inline">Capture</span>
          </button>
        </div>

        {/* Folder tree — a drawer, not permanent furniture */}
        {treeOpen && !wide && (
          <div className="border-t border-line bg-panel">
            <div className="mx-auto max-h-[50vh] w-full max-w-5xl overflow-y-auto px-3 py-3 sm:px-5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  All folders
                </span>
                <button
                  onClick={() => handleNewFolder(null)}
                  className="rounded-md p-1 text-ink-faint hover:bg-panel-2 hover:text-ink"
                  title="New top-level folder"
                >
                  <Icon.Plus width={14} height={14} />
                </button>
              </div>
              <FolderTree
                folders={data.folders}
                items={data.items}
                selected={folderId ?? ALL}
                onSelect={(id) => navigate(id === ALL ? null : id)}
                onDelete={handleDeleteFolder}
              />
            </div>
          </div>
        )}
      </header>

      <div className={"mx-auto flex w-full flex-1 " + (docked ? "max-w-[1400px]" : "max-w-5xl")}>
      {docked && (
        <aside className="sticky top-[57px] hidden max-h-[calc(100dvh-57px)] w-60 shrink-0 self-start overflow-y-auto border-r border-line bg-[#05080e] px-2.5 py-4 lg:block">
          <div className="mb-2 flex items-center justify-between px-1.5">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-faint">Folders</span>
            <button
              onClick={() => handleNewFolder(null)}
              className="rounded-md p-1 text-ink-faint hover:bg-panel-2 hover:text-ink"
              title="New top-level folder"
              aria-label="New top-level folder"
            >
              <Icon.Plus width={13} height={13} />
            </button>
          </div>
          <FolderTree
            folders={data.folders}
            items={data.items}
            selected={folderId ?? ALL}
            onSelect={(id) => navigate(id === ALL ? null : id)}
            onDelete={handleDeleteFolder}
          />
        </aside>
      )}
      <main className="min-w-0 flex-1 px-3 py-5 sm:px-5">
        {/* Ask bar — the front door to the Folders agent (⌘J). Shown wherever
            folders are on screen; elsewhere the floating launcher stays. */}
        {showAskBar && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const text = askDraft.trim();
              if (!text) return setAgentOpen(true);
              setAgentSay(text);
              setAskDraft("");
            }}
            className="mb-4 flex h-[42px] items-center gap-2.5 rounded-xl border border-brand/45 bg-gradient-to-r from-brand/[0.12] to-sky-400/[0.04] px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25"
          >
            <Icon.Sparkles width={15} height={15} className="shrink-0 text-brand" />
            <input
              ref={askRef}
              value={askDraft}
              onChange={(e) => setAskDraft(e.target.value)}
              placeholder={
                wide
                  ? "Ask Jarvis about your folders — or paste something and I'll find where it belongs"
                  : "Ask Jarvis, or paste to file…"
              }
              aria-label="Ask Jarvis about your folders"
              className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-[#c7c9ff]/75"
            />
            <kbd className="hidden shrink-0 rounded-md border border-line px-1.5 py-px font-mono text-[10px] text-ink-faint sm:inline">⌘J</kbd>
          </form>
        )}
        {activeTags.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-faint">Filtered by</span>
            {activeTags.map((t) => (
              <button
                key={t}
                onClick={() => toggleTag(t)}
                className="inline-flex items-center gap-1 rounded-full border border-brand bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand"
              >
                <Icon.Tag width={10} height={10} /> {t}
                <Icon.Close width={10} height={10} />
              </button>
            ))}
            <button
              onClick={() => setActiveTags([])}
              className="text-[11px] text-ink-faint hover:text-ink"
            >
              Clear
            </button>
          </div>
        )}

        {!ready ? (
          <p className="py-16 text-center text-sm text-ink-muted">Loading…</p>
        ) : searching ? (
          <SearchResults
            query={query}
            data={data}
            activeTags={activeTags}
            onToggleTag={toggleTag}
            onNavigate={navigate}
            onOpenItem={setDetailItem}
            onOpenProfile={openProfile}
          />
        ) : activeProfile ? (
          <ProfileView
            profile={activeProfile}
            data={data}
            onBack={() => setProfileId(null)}
            onData={setData}
            onOpenFolder={(id) => navigate(id)}
            onOpenItem={setDetailItem}
            onOpenMemory={() => {
              setProfileId(null);
              setHomeTab("memory");
            }}
            onAsk={(question) => {
              setProfileId(null);
              setAskQuestion(question);
            }}
            onToast={setToast}
          />
        ) : folderId === null ? (
          <>
            {!embedded && (
            <div
              role="tablist"
              aria-label="Dashboard home"
              className="mb-4 inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-panel p-1"
            >
              {HOME_TABS.map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={homeTab === tab.id}
                  onClick={() => setHomeTab(tab.id)}
                  className={
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition " +
                    (homeTab === tab.id
                      ? "bg-brand text-white"
                      : "text-ink-muted hover:bg-panel-2 hover:text-ink")
                  }
                >
                  <tab.icon width={14} height={14} />
                  {tab.label}
                </button>
              ))}
            </div>
            )}

            {homeTab === "folders" && (
              <>
              <FolderHome
                data={data}
                onOpen={navigate}
                onNewFolder={() => handleNewFolder(null)}
                onEditFolder={handleEditFolder}
                onMoveFolder={handleMoveFolder}
                onDeleteFolder={handleDeleteFolder}
                onOpenUnfiled={() => navigate(UNFILED)}
                onOpenPhotos={() => setHomeTab("photos")}
              />
              </>
            )}
            {homeTab === "profiles" && (
              // ONE Profiles app (owner, Nov 2026): the same one as Jarvis ›
              // Profile and /apps/profiles. Profiles imported every profile
              // that was on this board, and mirrors each one back here as a
              // folder under "Profiles", so Folders, Memory and Photos still
              // see them.
              <div className="overflow-hidden rounded-2xl border border-line" style={{ height: "max(560px, calc(100dvh - 160px))" }}>
                <ProfilesApp embedded />
              </div>
            )}
            {homeTab === "memory" && (
              <MemoryBoard
                data={data}
                onOpenFolder={navigate}
                onOpenItem={setDetailItem}
                onOpenProfile={openProfile}
                onAsk={(question) => setAskQuestion(question)}
              />
            )}
            {homeTab === "photos" && (
              <PhotosBoard
                key={photosNonce}
                data={data}
                onNavigate={navigate}
                onData={setData}
                onToast={setToast}
                onOpenItem={setDetailItem}
                onCalendarChanged={() => setCalendarNonce((n) => n + 1)}
                onAgent={(text) => setAgentSay(text)}
                barRef={photosBarRef}
              />
            )}
            {homeTab === "calendar" && (
              <CalendarBoard
                key={calendarNonce}
                onToast={setToast}
                onOpenItem={(id) => {
                  const it = data.items.find((x) => x.id === id);
                  if (it) setDetailItem(it);
                }}
              />
            )}
            {homeTab === "lists" && <ListsBoard />}
          </>
        ) : (
          <FolderWorkspace
            data={data}
            folderId={folderId === UNFILED ? null : folderId}
            isUnfiled={folderId === UNFILED}
            onNavigate={navigate}
            onData={setData}
            onToast={setToast}
            onOpenItem={setDetailItem}
            onNewFolder={handleNewFolder}
            onDeleteFolder={handleDeleteFolder}
            onRenameFolder={handleEditFolder}
          />
        )}
      </main>
      </div>

      {/* Agent */}
      <AgentChat
        open={agentOpen}
        onOpen={() => setAgentOpen(true)}
        onClose={() => setAgentOpen(false)}
        data={data}
        onData={(d) => {
          setData(d);
          setToast("Done");
        }}
        onOpenItem={(it) => {
          setAgentOpen(false);
          setDetailItem(it);
        }}
        ask={askQuestion}
        onAskConsumed={() => setAskQuestion(null)}
        onCalendarChanged={() => setCalendarNonce((n) => n + 1)}
        onPhotosChanged={() => setPhotosNonce((n) => n + 1)}
        label={embedded ? "Ask Jarvis" : undefined}
        say={agentSay}
        onSayConsumed={() => setAgentSay(null)}
        hideLauncher={showAskBar || onPhotos}
      />

      {securityOpen && (
        <SecurityDialog
          onClose={() => setSecurityOpen(false)}
          onData={setData}
          onToast={setToast}
        />
      )}

      <ProfileWizard
        open={Boolean(profileWizard)}
        initialKind={profileWizard?.kind}
        initialRole={profileWizard?.role}
        data={data}
        onClose={() => setProfileWizard(null)}
        onCreated={(next, profile) => {
          setData(next);
          setProfileWizard(null);
          setHomeTab("profiles");
          openProfile(profile.id);
          setToast("Profile created — folder and memory node included");
        }}
      />

      {folderDialog && (
        <FolderDialog
          title={
            folderDialog.mode === "edit"
              ? "Edit folder"
              : folderDialog.parentId
                ? "New sub-folder"
                : "New folder"
          }
          confirmLabel={folderDialog.mode === "edit" ? "Save" : "Create"}
          initial={folderDialog.mode === "edit" ? folderDialog.folder : undefined}
          onSubmit={submitFolder}
          onClose={() => setFolderDialog(null)}
        />
      )}

      {movingFolder && (
        <MoveFolderDialog
          folder={movingFolder}
          folders={data.folders}
          onMove={submitMove}
          onClose={() => setMovingFolder(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-elevated px-4 py-2 text-xs font-medium text-ink shadow-lg">
          {toast}
        </div>
      )}

      {captureOpen && (
        <CaptureModal
          folders={data.folders}
          existingTags={existingTags}
          onClose={() => setCaptureOpen(false)}
          onSaved={(d, count) => {
            setData(d);
            setCaptureOpen(false);
            setToast(count > 1 ? `Saved ${count} items` : "Saved");
          }}
        />
      )}
      {detailItem && (
        <ItemDetailModal
          item={data.items.find((i) => i.id === detailItem.id) ?? detailItem}
          folders={data.folders}
          onClose={() => setDetailItem(null)}
          onChange={setData}
          onDeleted={(d) => {
            setData(d);
            setDetailItem(null);
            setToast("Deleted");
          }}
          onAsk={(it) => {
            setDetailItem(null);
            setAskQuestion(it.title);
          }}
        />
      )}
    </div>
  );
}
