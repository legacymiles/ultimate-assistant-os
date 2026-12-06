"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Icon } from "../../icons";
import {
  categoryPath,
  createCategory,
  deleteCategory,
  getPhotos,
  getQueue,
  setSettings,
  updateCategory,
  PHOTOS_KEY,
  UNSORTED_PEOPLE_PATH,
} from "@/lib/recall/photos/store";
import { PHOTOS_ROOT } from "@/lib/recall/photos/types";
import type { PendingPhoto, PhotoCategory, PhotosData } from "@/lib/recall/photos/types";
import {
  approvePhotos,
  backupToDrive,
  importPhotos,
  keepDuplicate,
  reanalyze,
  rejectPhotos,
  retarget,
  confirmFace,
} from "@/lib/recall/photos/pipeline";
import { composeBatch } from "@/lib/recall/photos/compose";
import { readBatchPlan } from "@/lib/recall/photos/batch";
import type { BatchPlan } from "@/lib/recall/photos/batch";
import { driveConfigured, drivePickerConfigured, pickFromDrive } from "@/lib/recall/drive";
import {
  childFolders,
  descendantFolderIds,
  ensureFolderPath,
  folderPathString,
  getData,
  updateFolder,
} from "@/lib/recall/store";
import { AlbumDialog, type AlbumDraft } from "./AlbumDialog";
import { explainDriveFailure } from "@/lib/dashboard/driveBackup/driveApi";
import { folderPaths } from "@/lib/recall/classify";
import type { Folder, Item, RecallData } from "@/lib/recall/types";
import { loadLocal } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";
import { ReviewQueue, type NewAlbum } from "./ReviewQueue";
import { PeopleManager } from "./PeopleManager";
import { FaceRecognitionSection } from "./FaceRecognitionSection";
import { buildIdentities } from "@/lib/identity/registry";
import { useProfilesBlob } from "@/lib/identity/inbox";
import { IphoneSources } from "./IphoneSources";
import { VideosBoard } from "./VideosBoard";
import { cachedFaces } from "@/lib/identity/faces";
import { JarvisBar, type AlbumRef } from "../JarvisBar";
import { OccasionTray } from "./OccasionTray";
import type { AskPerson } from "@/lib/recall/photos/ask";
import { occasionsOf, ownVocabulary, OWN_KEY } from "@/lib/recall/photos/occasions";
import type { Occasion, OwnWordsAtRest } from "@/lib/recall/photos/occasions";
import { BentoCard, BentoGrid } from "@/components/magicui/bento-grid";
import { IDENTITY_CHANGED } from "@/lib/identity/sync";
import { relTime } from "@/lib/recall/folderStats";
import {
  ensureVideosRoot,
  importVideos,
  isVideoFile,
  isVideoItem,
  VIDEOS_ROOT,
} from "@/lib/recall/photos/videos";
import { gatherKnownPlaces } from "@/lib/dashboard/destinations/registry";

// ---------------------------------------------------------------------------
// Photos.
//
// One folder, many sub-folders, and a warm palette that is never used anywhere
// else in Dashboard — so the photo side is identifiable from across the room and
// from every other screen in the app.
//
// The sub-folders are ordinary Dashboard folders under "Photos", and the photos in
// them are ordinary Dashboard items. That is deliberate: it means the search box,
// the folder workspace and the assistant all work on photos for free, and a
// photo of a receipt is findable by what it SAYS, not by which folder it sits
// in. This screen is the specialised front door to that data, not a silo
// beside it.
// ---------------------------------------------------------------------------

interface Props {
  data: RecallData;
  /** Leaves Photos for the ordinary folder workspace (sections, notes, etc.). */
  onNavigate: (folderId: string) => void;
  onData: (data: RecallData) => void;
  onToast: (msg: string) => void;
  onOpenItem: (item: Item) => void;
  /** Bump when the calendar may have changed (an event photo was approved). */
  onCalendarChanged?: () => void;
  /**
   * Hand a line from the one bar to the Jarvis agent. It is the shell that
   * owns the chat, so a change to the library is carried out by the same agent
   * the rest of Dashboard uses — and shown for a yes before it happens.
   */
  onAgent?: (text: string) => void;
  /** The shell's ⌘K lands in the one bar while Photos is the open tab. */
  barRef?: RefObject<HTMLInputElement | null>;
}

export function PhotosBoard({
  data,
  onNavigate,
  onData,
  onToast,
  onOpenItem,
  onCalendarChanged,
  onAgent,
  barRef,
}: Props) {
  /**
   * Opening a photo folder stays INSIDE Photos as a gallery. The ordinary
   * folder workspace is a good page for notes, links and logins and a poor one
   * for two hundred pictures of your kids — a wall of thumbnails is how you
   * recognise a photo, and a filename is not.
   */
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  // Profiles is the one people store; this screen reads it to tell who is
  // actually enrolled. Re-reads whenever any surface writes people out.
  const [profiles] = useProfilesBlob();
  const [photos, setPhotos] = useState<PhotosData>(() => ({
    people: [],
    categories: [],
    settings: { driveBackup: false },
  }));
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /**
   * The folder grid, or every picture in the library at once. "All photos" is
   * the view that answers "where did that go" without having to remember which
   * album the sorting chose — it reads straight through the folder tree.
   */
  const [view, setView] = useState<"folders" | "all" | "videos">("folders");
  /** Open with null to create a folder, or with a category to teach one. */
  const [albumEdit, setAlbumEdit] = useState<{ category: PhotoCategory | null } | null>(null);
  /**
   * An instruction for the next batch, staged from the one bar ("make these
   * into a collage"). It used to have a box of its own; it is now whatever the
   * bar understood as being about photos that are not here yet, and it shows
   * as a chip beside Add photos so it is never carried out invisibly.
   */
  const [instruction, setInstruction] = useState("");
  /** iPhone import / Autopilot: a quiet chip that opens the full panel. */
  const [iphoneOpen, setIphoneOpen] = useState(false);
  /** What the agent did with those instructions on the last import. */
  const [planNote, setPlanNote] = useState<{ note?: string; couldNot: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPhotos(getPhotos());
    setPending(getQueue());
  }, []);

  useRemotePull(PHOTOS_KEY, () => setPhotos(getPhotos()));

  // Profiles is the one people store, and a rename there renames the person
  // here, in the tags on their photos and in the face templates. Without this
  // the screen keeps the name it was drawn with, which reads as "the rename
  // did not work" on the page where you go to check that it did.
  useEffect(() => {
    const again = () => {
      setPhotos(getPhotos());
      onData(getData());
    };
    window.addEventListener(IDENTITY_CHANGED, again);
    return () => window.removeEventListener(IDENTITY_CHANGED, again);
  }, [onData]);

  const existingTags = useMemo(() => {
    const set = new Set<string>();
    for (const it of data.items) for (const t of it.tags) set.add(t);
    return [...set];
  }, [data.items]);

  const paths = useMemo(() => folderPaths(data.folders), [data.folders]);

  // Photo folders that actually exist, with their live counts.
  const root = data.folders.find(
    (f) => f.parentId === null && (f.role === "photos" || f.name.toLowerCase() === PHOTOS_ROOT.toLowerCase()),
  );
  /**
   * The photo albums — every child of Photos EXCEPT the Videos branch.
   *
   * Videos is a child folder like any other so that search, the folder
   * workspace and the Drive backup treat it as one. It is left out here because
   * this list is the album list: a "Videos" tile reading "empty" beside
   * Me & My Son would be wrong twice over — the clips are not photos, so they
   * are not counted, and its rules are not people rules.
   */
  const subFolders = useMemo(
    () =>
      root
        ? childFolders(data.folders, root.id).filter(
            (f) => f.name.toLowerCase() !== VIDEOS_ROOT.toLowerCase(),
          )
        : [],
    [data.folders, root],
  );
  /** Clips in the Videos branch — the count on the view switch. */
  const totalVideos = useMemo(() => {
    const videos = root
      ? childFolders(data.folders, root.id).find(
          (f) => f.name.toLowerCase() === VIDEOS_ROOT.toLowerCase(),
        )
      : null;
    if (!videos) return 0;
    const ids = descendantFolderIds(data.folders, videos.id);
    return data.items.filter((i) => i.folderId && ids.has(i.folderId) && isVideoItem(i)).length;
  }, [data.folders, data.items, root]);

  /**
   * Photos counted THROUGH the tree, not just the folder itself.
   *
   * A tile that says "empty" because the pictures are one level down is worse
   * than no count at all — it reads as lost data. Every count here, and the
   * total in the header, is the whole subtree.
   */
  const deepCount = useCallback(
    (folderId: string) => {
      const ids = descendantFolderIds(data.folders, folderId);
      return data.items.filter((i) => i.kind === "image" && i.folderId && ids.has(i.folderId)).length;
    },
    [data.folders, data.items],
  );
  const countOf = useCallback((folder: Folder) => deepCount(folder.id), [deepCount]);

  /** Every picture anywhere under Photos, newest first. */
  const allPhotos = useMemo(() => {
    if (!root) return [];
    const ids = descendantFolderIds(data.folders, root.id);
    return data.items
      .filter((i) => i.kind === "image" && i.folderId && ids.has(i.folderId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.folders, data.items, root]);

  /**
   * The tile list is the CATEGORIES, not the folders on disk — an empty
   * "Me & My Son" should be visible and reassuring before its first photo
   * arrives, not appear out of nowhere later. Folders that exist but have no
   * matching rule (Unsorted, Events, anything the user made by hand) are
   * appended so nothing is ever hidden.
   */
  const tiles = useMemo(() => {
    const byName = new Map(subFolders.map((f) => [f.name.toLowerCase(), f]));
    const claimed = new Set<string>();
    const fromCategories = photos.categories.map((c) => {
      const folder = byName.get(c.name.toLowerCase());
      if (folder) claimed.add(folder.id);
      return {
        key: c.id,
        name: c.name,
        description: c.description,
        count: folder ? countOf(folder) : 0,
        folderId: folder?.id ?? null,
        category: c as PhotoCategory | null,
      };
    });
    const extras = subFolders
      .filter((f) => !claimed.has(f.id))
      .map((f) => ({
        key: f.id,
        name: f.name,
        description: f.description,
        count: countOf(f),
        folderId: f.id,
        category: null as PhotoCategory | null,
      }));
    return [...fromCategories, ...extras];
  }, [photos.categories, subFolders, countOf]);

  const totalPhotos = allPhotos.length;

  /**
   * The wall: which album is the big tile, and how wide each of the rest runs.
   *
   * The fullest album leads, two columns wide and two rows tall, because a
   * bento only earns its keep if size means something — an album with four
   * hundred photos in it and an empty one are not the same object. The others
   * keep the order the categories already have (a rule the owner can see is
   * stable), and the last row stretches so the wall never ends on a gap.
   */
  const wall = useMemo(() => {
    type Span = "hero" | "one" | "two" | "three";
    if (!tiles.length) return [] as { t: (typeof tiles)[number]; span: Span }[];
    const best = tiles.reduce((a, b) => (b.count > a.count ? b : a));
    const hero = tiles.length > 1 && best.count > 0 ? best : null;
    const rest = hero ? tiles.filter((t) => t.key !== hero.key) : tiles;
    const out: { t: (typeof tiles)[number]; span: Span }[] = [
      ...(hero ? [{ t: hero, span: "hero" as Span }] : []),
      ...rest.map((t) => ({ t, span: "one" as Span })),
    ];
    // Two tiles fit beside the hero; everything after that is full rows of three.
    const tail = hero ? Math.max(0, rest.length - 2) : rest.length;
    const over = tail % 3;
    if (over === 1 && out.length > 1) out[out.length - 1].span = "three";
    else if (over === 2 && out.length > 2) out[out.length - 2].span = "two";
    return out;
  }, [tiles]);

  // ----- import ------------------------------------------------------------

  /**
   * Bring a batch in — after doing whatever the instructions asked for.
   *
   * "Make these into a collage" has to happen BEFORE anything is queued, or the
   * user reviews six photos of a truck and a collage nobody asked to keep. So
   * the agent reads the instruction first, the pictures are combined on a
   * canvas here in the browser, and it is the ONE finished picture that goes
   * into the queue, gets filed, and is backed up.
   */
  async function runImport(incoming: File[]) {
    if (!incoming.length) return;

    /*
     * Videos in the batch are FILED, not refused.
     *
     * Every way into this screen — the camera roll, a drop, the Drive picker,
     * the iPhone Shortcut — hands over whatever the person selected, and a
     * phone album does not separate the stills from the clips. This used to
     * count them as "skipped (not images)", which is a silent loss dressed up
     * as a message: the clip they meant to bring in simply was not there
     * afterwards. They cannot be read, captioned or sorted by face, so they go
     * straight into Photos › Videos and the toast says where.
     */
    const clips = incoming.filter(isVideoFile);
    if (clips.length) {
      setBusy(`Storing ${clips.length} ${clips.length === 1 ? "video" : "videos"}…`);
      const { folderId } = ensureVideosRoot();
      if (folderId) {
        const res = await importVideos({
          files: clips,
          folderId,
          onProgress: (p) => setBusy(`Storing video ${p.index} of ${p.total} — ${p.name}`),
        });
        onData(getData());
        const failed = res.failed.length ? ` · ${res.failed[0].name}: ${res.failed[0].reason}` : "";
        onToast(
          `${res.added} ${res.added === 1 ? "video" : "videos"} filed under Photos › ${VIDEOS_ROOT}${failed}`,
        );
      }
      setBusy(null);
    }

    let files = incoming.filter((f) => !isVideoFile(f));
    if (!files.length) return;
    const note = instruction.trim();
    setPlanNote(null);

    let plan: BatchPlan | null = null;
    if (note) {
      setBusy("Reading your instructions…");
      plan = await readBatchPlan(note, files);
    }

    let composite: { kind: "collage"; sources: string[] } | null = null;
    if (plan && (plan.collage || plan.caption)) {
      setBusy(plan.collage ? "Building the collage…" : "Adding your words…");
      try {
        const made = await composeBatch({
          files,
          collage: plan.collage,
          caption: plan.caption,
          title: plan.title,
        });
        if (plan.collage) {
          // Counted as one picture, on purpose: the originals are still in the
          // camera roll, and queueing all seven would undo the thing that was
          // asked for.
          composite = { kind: "collage", sources: files.map((f) => f.name) };
          files = [made];
        } else {
          // Words on ONE picture. Anything else in the batch comes in untouched
          // rather than being silently dropped.
          files = [made, ...files.slice(1)];
        }
      } catch (err) {
        plan = {
          ...plan,
          couldNot: [...plan.couldNot, err instanceof Error ? err.message : "That edit failed."],
        };
      }
    }
    if (plan && (plan.note || plan.couldNot.length)) {
      setPlanNote({ note: plan.note, couldNot: plan.couldNot });
    }

    setBusy("Storing photos…");
    const existing = new Set(getQueue().map((q) => q.id));
    const out = await importPhotos({
      files,
      folderPaths: paths,
      existingTags,
      instruction: note || undefined,
      composite,
      onProgress: (p) =>
        setBusy(
          p.stage === "storing"
            ? `Storing ${p.done + 1} of ${p.total}…`
            : p.stage === "analyzing"
              ? `Reading ${p.done} of ${p.total}…`
              : null,
        ),
      onQueue: setPending,
    });
    setPending(out.queue);

    // "…and put them in my Jobs folder". The folder is created if it is new —
    // nothing is committed by that: the photos sit in the review queue showing
    // exactly where they are headed, and an empty folder is one click to delete.
    if (plan?.album) {
      const queuedNow = out.queue.filter((q) => !existing.has(q.id)).map((q) => q.id);
      if (queuedNow.length) fileInto(plan.album, queuedNow);
    }
    setBusy(null);

    // Say exactly what happened, including what did NOT come in — a silent
    // drop on a big import is how you lose photos without noticing.
    const bits = [`${out.accepted} ready to review`];
    if (out.deferred) bits.push(`${out.deferred} held back — clear the queue first`);
    if (out.skipped) bits.push(`${out.skipped} skipped (not images)`);
    onToast(bits.join(" · "));
  }

  /** Point queued photos at an album by name, making it if it does not exist. */
  function fileInto(albumName: string, photoIds: string[]) {
    const wanted = albumName.trim().toLowerCase();
    let cat = photos.categories.find((c) => c.name.trim().toLowerCase() === wanted);
    if (!cat) {
      const next = makeAlbum({ name: albumName.trim(), description: "", requires: [], exact: false, refs: [] });
      cat = next.categories.find((c) => c.name.trim().toLowerCase() === wanted);
    }
    if (!cat) return;
    let queue = getQueue();
    for (const id of photoIds) queue = retarget(id, categoryPath(cat), cat.id);
    setPending(queue);
  }

  async function importFromDrive() {
    try {
      setBusy("Opening Google Drive…");
      const picked = await pickFromDrive();
      const files: File[] = [];
      for (const d of picked) {
        if (!d.dataUrl) continue;
        const blob = await (await fetch(d.dataUrl)).blob();
        files.push(new File([blob], d.name, { type: blob.type || "image/jpeg" }));
      }
      setBusy(null);
      if (!files.length) return onToast("No images picked");
      await runImport(files);
    } catch (err) {
      setBusy(null);
      onToast(err instanceof Error ? err.message : "Drive import failed");
    }
  }

  // ----- review actions ----------------------------------------------------

  async function approve(ids: string[]) {
    setBusy(`Filing ${ids.length} ${ids.length === 1 ? "photo" : "photos"}…`);
    const res = await approvePhotos({ photoIds: ids });
    setPending(getQueue());
    onData(getData());
    setBusy(null);
    if (res.eventsCreated) onCalendarChanged?.();

    const bits = [`Filed ${res.filed}`];
    if (res.filedElsewhere) bits.push(`${res.filedElsewhere} sent to other apps`);
    if (res.eventsCreated) bits.push(`${res.eventsCreated} on the calendar`);
    if (res.backedUp) bits.push(`${res.backedUp} backed up`);
    if (res.backupFailed) bits.push(`${res.backupFailed} failed to back up`);
    if (res.backupNeedsTap) bits.push("press Back up — Google needs a fresh OK");
    if (res.problems.length) {
      // A bare count gave the user nothing to act on — the reason is the useful
      // part, so the first one is shown in full. The photo stays in the queue.
      bits.push(`${res.problems.length} couldn't be filed: ${res.problems[0].error}`);
    }
    onToast(bits.join(" · "));
  }

  async function reject(ids: string[]) {
    setPending(await rejectPhotos(ids, { learn: true }));
    onToast(`Discarded ${ids.length}`);
  }

  async function reread(id: string, forceRoute?: string, userPrompt?: string) {
    const hasPrompt = Boolean(userPrompt || pending.find((p) => p.id === id)?.userPrompt);
    setBusy(
      userPrompt
        ? "The agent is reading your instructions and the photo…"
        : forceRoute
          ? "Reading it again for that app…"
          : "Re-reading…",
    );
    // Tell the agent what already exists: cookbooks, board sections and photo
    // albums. That is what lets "my desert cookbook" land in the existing
    // "Desserts" rather than a near-duplicate beside it.
    const knownPlaces =
      hasPrompt || forceRoute
        ? { ...(await gatherKnownPlaces()), "photo albums": photos.categories.map((c) => c.name) }
        : undefined;
    setPending(
      await reanalyze(id, paths, existingTags, {
        instruction: instruction.trim() || undefined,
        forceRoute,
        userPrompt,
        knownPlaces,
      }),
    );
    setBusy(null);
  }

  /**
   * Create a photo folder, both halves of it: the RULE that sorts photos into
   * it, and the real Dashboard folder it files into.
   *
   * Both, always. A rule with no folder is a destination that shows as empty
   * until its first photo; a folder with no rule never sorts anything. Making
   * one without the other is the bug this function exists to prevent.
   */
  function makeAlbum(draft: AlbumDraft): PhotosData {
    const next = createCategory({
      name: draft.name,
      description: draft.description || undefined,
      requires: draft.requires,
      exact: draft.exact,
      // A folder with nobody chosen must NEVER match on people alone: custom
      // rules sort ahead of the family ones, so "any one person" would swallow
      // every photo of a person. A count no real photo reaches leaves it to the
      // reference pictures, or to the user.
      minPeople: draft.requires.length || 999,
      refs: draft.refs,
      refHint: draft.description || undefined,
    });
    setPhotos(next);
    // The real folder, created now rather than on the first photo, so it is on
    // the Folders tab and in the next Drive backup straight away.
    ensureFolderPath([PHOTOS_ROOT, draft.name.trim()], false);
    onData(getData());
    return next;
  }

  function createAlbum(photoId: string, album: NewAlbum) {
    const next = makeAlbum({
      name: album.name,
      description: "",
      requires: album.requires,
      exact: album.exact,
      refs: [],
    });
    const made = [...next.categories]
      .reverse()
      .find((c) => !c.builtIn && c.name === album.name.trim());
    if (made) setPending(retarget(photoId, categoryPath(made), made.id));
    onToast(`Album “${album.name}” created`);
  }

  /** Save the dialog — a new folder, or changes to one that exists. */
  function saveAlbum(draft: AlbumDraft) {
    const editing = albumEdit?.category ?? null;
    if (!editing) {
      makeAlbum(draft);
      onToast(`Folder “${draft.name}” created`);
    } else {
      const was = editing.name;
      setPhotos(
        updateCategory(editing.id, {
          name: draft.name,
          description: draft.description,
          requires: draft.requires,
          exact: draft.exact,
          refs: draft.refs,
          refHint: draft.description,
        }),
      );
      // A renamed rule whose folder kept the old name would file into a second
      // folder beside the first, so the folder is renamed with it.
      const folder = root ? childFolders(data.folders, root.id).find((f) => f.name === was) : null;
      if (folder && folder.name !== draft.name) {
        updateFolder(folder.id, { name: draft.name, description: draft.description });
      } else if (folder) {
        updateFolder(folder.id, { name: folder.name, description: draft.description });
      } else {
        ensureFolderPath([PHOTOS_ROOT, draft.name], false);
      }
      onData(getData());
      onToast(
        draft.refs.length
          ? `“${draft.name}” now sorts by ${draft.refs.length} reference ${draft.refs.length === 1 ? "picture" : "pictures"}`
          : `“${draft.name}” saved`,
      );
    }
    setAlbumEdit(null);
  }

  /**
   * Remove the RULE, never the pictures. The folder and everything filed in it
   * stay exactly where they are on the Folders tab — deleting photos is not
   * something an "edit folder" dialog should ever be able to do by accident.
   */
  function removeAlbum() {
    const editing = albumEdit?.category;
    if (!editing) return;
    setPhotos(deleteCategory(editing.id));
    setAlbumEdit(null);
    onToast(`“${editing.name}” will not sort new photos any more. The folder and its photos are untouched.`);
  }

  // ----- backup ------------------------------------------------------------

  /**
   * Back everything up — the SAME backup the Folders tab runs, on purpose.
   *
   * Photos used to have a Drive path of their own that uploaded into a separate
   * folder, flat but for one level of album names, and could not see a
   * sub-folder inside an album at all. Now there is one backup: it mirrors the
   * folder tree exactly as it appears here, at any depth, and matches by id so
   * a renamed album moves on Drive instead of being uploaded again beside the
   * old copy. "Just like everything else" is the whole point.
   */
  async function backupEverything() {
    setBusy("Checking what is already on Drive…");
    try {
      const summary = await backupToDrive((p) =>
        setBusy(
          p.stage === "scanning"
            ? "Checking what is already on Drive…"
            : `Backing up ${p.done + 1} of ${p.total}${p.current ? ` — ${p.current}` : ""}`,
        ),
      );
      onData(getData());
      const bits = [`${summary.created} added`, `${summary.updated} updated`];
      if (summary.unchanged) bits.push(`${summary.unchanged} already there`);
      if (summary.failed.length) bits.push(`${summary.failed.length} failed`);
      if (summary.notOnThisDevice.length) {
        bits.push(`${summary.notOnThisDevice.length} stored on another device`);
      }
      onToast(`Google Drive: ${bits.join(" · ")}`);
    } catch (err) {
      onToast(explainDriveFailure(err instanceof Error ? err.message : "Backup failed"));
    }
    setBusy(null);
  }

  const openFolder = openFolderId ? data.folders.find((f) => f.id === openFolderId) ?? null : null;
  const openPhotos = useMemo(
    () => (openFolder ? data.items.filter((i) => i.folderId === openFolder.id) : []),
    [data.items, openFolder],
  );
  /** Folders nested inside the open one — shown, not hidden, at every depth. */
  const openSubFolders = useMemo(
    () => (openFolder ? childFolders(data.folders, openFolder.id) : []),
    [data.folders, openFolder],
  );

  if (openFolder) {
    return (
      <Gallery
        folder={openFolder}
        items={openPhotos}
        subFolders={openSubFolders}
        countIn={deepCount}
        driveEnabled={driveConfigured()}
        busy={busy}
        onBack={() => setOpenFolderId(null)}
        onOpenFolder={setOpenFolderId}
        onOpenItem={onOpenItem}
        onOpenWorkspace={() => onNavigate(openFolder.id)}
        onBackup={() => void backupEverything()}
      />
    );
  }

  // What the library holds goes to Jarvis Memory as an index — counts, dates
  // and names, never pixels — so "do I have any Thanksgiving photos?" is
  // answered from the library instead of guessed at. Unchanged costs nothing.
  /**
   * The occasion words this library actually uses: the built-in vocabulary
   * plus anything the owner typed themselves. One list, so the memory index,
   * the tray and the chips on the album wall all read a tag the same way.
   */
  const vocab = useMemo<Occasion[]>(
    () => ownVocabulary(loadLocal<OwnWordsAtRest | null>(OWN_KEY, null)),
    [allPhotos],
  );

  const taggedOccasions = useMemo(
    () => occasionsOf(allPhotos.flatMap((i) => i.tags ?? []), vocab).length,
    [allPhotos, vocab],
  );

  useEffect(() => {
    if (!allPhotos.length) return;
    void import("@/lib/recall/photos/occasionRun").then((m) =>
      m.syncOccasionMemory(
        allPhotos,
        vocab,
        photos.people.map((p) => ({ id: p.identityId ?? undefined, name: p.name })),
      ),
    );
  }, [allPhotos, vocab, photos.people]);

  /**
   * Who a question may name. The role comes along so "my son" finds him
   * without his name — which is how people actually ask.
   */
  const askPeople = useMemo<AskPerson[]>(
    () => photos.people.map((p) => ({ id: p.identityId ?? undefined, name: p.name, role: p.role })),
    [photos.people],
  );

  /** Photos a person appears in, anywhere under Photos (by identity, else by name). */
  const photosOf = (person: PhotosData["people"][number]) =>
    allPhotos.filter(
      (it) =>
        (person.identityId && it.identityIds?.includes(person.identityId)) ||
        it.people?.some((n) => n.toLowerCase() === person.name.toLowerCase()),
    ).length;

  /** An album's cover pictures (newest first), who is in it and when it last changed. */
  const albumLook = (folderId: string) => {
    const ids = descendantFolderIds(data.folders, folderId);
    const inside = data.items
      .filter((i) => i.folderId && ids.has(i.folderId))
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    const people = [...new Set(inside.flatMap((i) => i.people ?? []))];
    return {
      covers: inside.map((i) => i.attachment?.url).filter((u): u is string => Boolean(u)).slice(0, 3),
      people,
      // What this album was taken FOR, read off the photos' own tags — the
      // wall's big tile wears them, so "thanksgiving" is a glance, not a query.
      occasions: occasionsOf(inside.flatMap((i) => i.tags ?? []), vocab),
      updatedAt: inside[0] ? inside[0].updatedAt || inside[0].createdAt : null,
    };
  };

  /**
   * The album a set of answers lives in, when they all live in one. "Open
   * album" has to be the album the photos are actually in — offering the
   * fullest one, or the first, would send the owner somewhere the answer is
   * not.
   */
  const albumOf = useCallback(
    (hits: Item[]): AlbumRef | null => {
      if (!hits.length) return null;
      const ids = new Set(hits.map((i) => i.folderId).filter((x): x is string => Boolean(x)));
      if (ids.size !== 1) return null;
      const id = [...ids][0];
      const folder = data.folders.find((f) => f.id === id);
      return folder ? { folderId: folder.id, name: folder.name } : null;
    },
    [data.folders],
  );

  const needsSetup = photos.people.length === 0;
  // A person who comes from Profiles NEVER holds reference faces here — theirs
  // are supplied from their profile at match time — so counting `p.refs` told
  // the owner that everybody they had just enrolled still had no photos. Ask
  // the profiles instead; `enrolled` is consent AND an authorized reference.
  const enrolledIds = useMemo(
    () => new Set((profiles ? buildIdentities(profiles) : []).filter((c) => c.enrolled).map((c) => c.id)),
    [profiles],
  );
  const withoutFaces = photos.people.filter((p) => (p.identityId ? !enrolledIds.has(p.identityId) : p.refs.length === 0));

  return (
    <div>
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="mr-auto flex flex-wrap items-end gap-x-3 gap-y-0.5">
          <div>
            <p className="font-mono text-[10.5px] text-ink-faint">All › Photos</p>
            <h1 className="text-xl font-bold tracking-tight text-ink">Photos</h1>
          </div>
          <p className="pb-1 text-[11px] tabular-nums text-ink-faint">
            {totalPhotos} {totalPhotos === 1 ? "photo" : "photos"} · {photos.people.length}{" "}
            {photos.people.length === 1 ? "person" : "people"}
            {pending.length > 0 && ` · ${pending.length} to review`}
            {totalVideos > 0 && ` · ${totalVideos} ${totalVideos === 1 ? "clip" : "clips"}`}
          </p>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void runImport(files);
          }}
        />
        <button
          onClick={() => setPeopleOpen(true)}
          className={
            "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[12px] font-medium transition " +
            (withoutFaces.length || needsSetup
              ? "border-amber-400/50 bg-amber-400/10 text-amber-200"
              : "border-line text-ink-muted hover:text-ink")
          }
        >
          <Icon.Users width={14} height={14} />
          <span className="hidden sm:inline">People</span>
          {(needsSetup || withoutFaces.length > 0) && (
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
          )}
        </button>
        <button
          onClick={() => setAlbumEdit({ category: null })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-2 text-[12px] font-medium text-ink-muted transition hover:text-ink"
        >
          <Icon.Plus width={14} height={14} />
          <span className="hidden sm:inline">New folder</span>
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          title="Backup and folder rules"
          aria-label="Photo settings"
          className="rounded-xl border border-line p-2 text-ink-muted transition hover:text-ink"
        >
          <Icon.Settings width={15} height={15} />
        </button>
        {driveConfigured() && (
          <button
            onClick={() => void backupEverything()}
            disabled={Boolean(busy)}
            title="Back the whole library up to Google Drive — every folder, at any depth"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-2 text-[12px] font-medium text-ink-muted transition hover:text-ink disabled:opacity-40"
          >
            <Icon.Upload width={14} height={14} />
            <span className="hidden sm:inline">Back up</span>
          </button>
        )}
        {drivePickerConfigured() && (
          <button
            onClick={() => void importFromDrive()}
            disabled={Boolean(busy)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-2 text-[12px] font-medium text-ink-muted transition hover:text-ink disabled:opacity-40"
          >
            <Icon.Download width={14} height={14} />
            <span className="hidden sm:inline">From Drive</span>
          </button>
        )}
        {/* What the bar staged for the next batch. Visible, and removable:
            an instruction carried out invisibly is how a collage nobody asked
            for ends up in the review queue. */}
        {instruction && (
          <span
            className="inline-flex max-w-[340px] items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/[0.07] px-2.5 py-2 text-[11.5px] text-amber-200"
            title={`Applies to the next photos you add: ${instruction}`}
          >
            <Icon.Sparkles width={13} height={13} className="shrink-0" />
            <span className="truncate">{instruction}</span>
            <button
              onClick={() => setInstruction("")}
              aria-label="Forget that instruction"
              className="shrink-0 text-amber-200/70 transition hover:text-amber-100"
            >
              <Icon.Close width={11} height={11} />
            </button>
          </span>
        )}
        <button
          onClick={() => fileRef.current?.click()}
          disabled={Boolean(busy)}
          title="Pick anything from your camera roll — videos in the selection are filed under Photos › Videos"
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-[13px] font-semibold text-black transition hover:bg-amber-400 disabled:opacity-40"
        >
          <Icon.Upload width={15} height={15} />
          {busy ? "Working…" : "Add photos"}
        </button>
      </div>

      {planNote && (
        <div className="mb-2 rounded-xl border border-brand/30 bg-brand/[0.06] px-3 py-2 text-[11.5px] leading-relaxed">
          {planNote.note && (
            <p className="flex items-center gap-1.5 text-ink">
              <Icon.Sparkles width={12} height={12} className="shrink-0 text-brand" />
              {planNote.note}
            </p>
          )}
          {planNote.couldNot.map((line, i) => (
            <p key={i} className="mt-0.5 text-amber-300">
              {line}
            </p>
          ))}
        </div>
      )}

      {/* Quiet status chips: iPhone import and who Photos can recognise. */}
      <div className="mb-3 mt-2.5 flex flex-wrap gap-2">
        <button
          onClick={() => setIphoneOpen((v) => !v)}
          aria-expanded={iphoneOpen}
          className={
            "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] transition " +
            (iphoneOpen ? "border-brand/50 bg-brand/10 text-ink" : "border-line bg-panel text-ink-muted hover:text-ink")
          }
        >
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
          Get photos from your iPhone
          <Icon.Chevron width={10} height={10} className={"transition " + (iphoneOpen ? "-rotate-90" : "rotate-90")} />
        </button>
        {needsSetup ? (
          <button
            onClick={() => setPeopleOpen(true)}
            title="Add yourself, your partner and your kids, with two or three clear photos of each face. New photos then sort into Selfies, Me & …, My Little Family and a folder per person — and receipts, screenshots or flyers go to your knowledge base or calendar instead."
            className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/[0.07] px-3 py-1 text-[11px] text-amber-200 transition hover:bg-amber-400/15"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            Teach who&apos;s who — add people so photos sort by face
          </button>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-[11px] text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {photos.people.length - withoutFaces.length} of {photos.people.length}{" "}
            {photos.people.length === 1 ? "person" : "people"} recognisable
          </span>
        )}
        {!needsSetup && withoutFaces.length > 0 && (
          <button
            onClick={() => setPeopleOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/[0.07] px-3 py-1 text-[11px] text-amber-200 transition hover:bg-amber-400/15"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            {withoutFaces.map((p) => p.name).join(", ")} {withoutFaces.length === 1 ? "has" : "have"} no reference photos
          </button>
        )}
      </div>

      {iphoneOpen && (
        <div className="mb-3">
          <IphoneSources busy={Boolean(busy)} onImport={(files) => runImport(files)} onToast={onToast} />
          <p className="-mt-1 mb-1 text-[11px] leading-relaxed text-ink-faint">
            <strong className="text-ink-muted">Two ways in.</strong> <em>Import now</em> opens your camera roll and
            you pick — a web page cannot select photos for you, which is an iOS rule, not a missing feature here.{" "}
            <em>Autopilot</em> installs a Shortcut on the phone that takes the last N by itself and can run
            unattended; that is the only path that syncs without you.
          </p>
        </div>
      )}

      {busy && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-[11.5px] text-amber-200">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
          {busy}
        </div>
      )}

      {/* The one bar. Four places to type became this (owner, Dec 6 2026):
          it finds photos for free off the tags, stages an instruction for the
          next import, and hands a change or a question to the Jarvis agent. */}
      <JarvisBar
        lane={{
          id: "photos",
          placeholder: [
            "Ask Jarvis — find a photo, move it, or ask for help…",
            "Ask Jarvis — find or move…",
          ],
          tries: [
            "thanksgiving with my son",
            "move the beach ones into Summer",
            "how do I get photos off my iPhone?",
          ],
          find: {
            kind: "card",
            items: allPhotos,
            albumOf,
            onOpenItem,
            onOpenAlbum: (folderId) => setOpenFolderId(folderId),
          },
          onBatch: (text) => setInstruction(text),
          batchAction: { label: "Add photos", run: () => fileRef.current?.click() },
        }}
        people={askPeople}
        vocab={vocab}
        working={Boolean(busy)}
        inputRef={barRef}
        onAgent={(text) => onAgent?.(text)}
      />

      {/* Face recognition — profile photos waiting on a yes, and who Autopilot
          is looking for. Above the review queue because it is why a photo in
          that queue came back unidentified. */}
      <FaceRecognitionSection onToast={onToast} onItemsChanged={() => onData(getData())} />

      {/* WHO is answered above; this answers WHEN. */}
      <OccasionTray
        items={allPhotos}
        people={photos.people.map((p) => p.name)}
        onToast={onToast}
        onTagged={() => onData(getData())}
      />

      {/* Needs you — the review queue, under a heading that says what it is. */}
      {pending.length > 0 && (
        <div className="mb-2 mt-1 flex items-baseline gap-2.5">
          <h2 className="text-[13px] font-bold text-ink">Needs you</h2>
          <span className="text-[11px] text-ink-faint">
            {pending.length} {pending.length === 1 ? "photo" : "photos"} waiting for a yes
          </span>
        </div>
      )}
      <ReviewQueue
        pending={pending}
        photos={photos}
        busy={Boolean(busy)}
        onApprove={(ids) => void approve(ids)}
        onReject={(ids) => void reject(ids)}
        onRetarget={(id, path, catId) => setPending(retarget(id, path, catId))}
        onReanalyze={(id) => void reread(id)}
        onSendTo={(id, routeId, prompt) => void reread(id, routeId, prompt)}
        onKeepDuplicate={(id) => setPending(keepDuplicate(id))}
        onCreateAlbum={(id, album) => createAlbum(id, album)}
        onConfirmFace={(id, personId, yes) => setPending(confirmFace(id, personId, yes))}
      />

      {/* People — who Photos can recognise, from Profiles. */}
      {photos.people.length > 0 && (
        <section className="mb-2 mt-5">
          <div className="mb-2.5 flex items-baseline gap-2.5">
            <h2 className="text-[13px] font-bold text-ink">People</h2>
            <span className="text-[11px] text-ink-faint">
              {photos.people.some((p) => p.identityId) ? "from Profiles · face recognition on" : "the faces Photos sorts by"}
            </span>
            <button onClick={() => setPeopleOpen(true)} className="ml-auto text-[11px] text-brand hover:underline">
              Manage →
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {photos.people.map((person) => {
              const face = person.identityId ? cachedFaces(person.identityId)[0] : person.refs[0];
              const n = photosOf(person);
              return (
                <button
                  key={person.id}
                  onClick={() => setPeopleOpen(true)}
                  className="group w-[84px] shrink-0 text-center"
                  title={person.identityId ? `${person.name} — from Profiles` : person.name}
                >
                  <span className="mx-auto block h-16 w-16 overflow-hidden rounded-full border-2 border-[#1d2a44] bg-gradient-to-br from-brand/40 to-sky-400/20 transition group-hover:border-brand/60">
                    {face ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={face} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-ink">
                        {person.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <span className="mt-1.5 block truncate text-[12px] font-semibold text-ink">{person.name}</span>
                  <span className="block text-[10.5px] tabular-nums text-ink-faint">
                    {n} {n === 1 ? "photo" : "photos"}
                  </span>
                </button>
              );
            })}
            <button onClick={() => setPeopleOpen(true)} className="group w-[84px] shrink-0 text-center">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-line text-ink-faint transition group-hover:border-brand/60 group-hover:text-brand">
                <Icon.Plus width={18} height={18} />
              </span>
              <span className="mt-1.5 block text-[12px] font-semibold text-ink">Add people</span>
              <span className="block text-[10.5px] text-ink-faint">in Profiles</span>
            </button>
          </div>
        </section>
      )}

      {/* Folders, the whole library at once, or the video branch */}
      <div className="mb-3 mt-5 flex items-center gap-1 border-b border-line">
        {(["folders", "all", "videos"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={
              "-mb-px border-b-2 px-2.5 py-2 text-[12px] font-medium transition " +
              (view === v ? "border-amber-400 text-ink" : "border-transparent text-ink-faint hover:text-ink")
            }
          >
            {v === "folders"
              ? "Folders"
              : v === "all"
                ? `All photos (${totalPhotos})`
                : `Videos (${totalVideos})`}
          </button>
        ))}
      </div>

      {view === "videos" ? (
        <VideosBoard
          data={data}
          onData={onData}
          onToast={onToast}
          onNavigate={onNavigate}
        />
      ) : view === "all" ? (
        allPhotos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-panel/40 px-6 py-14 text-center">
            <Icon.Image width={28} height={28} className="mx-auto mb-3 text-ink-faint" />
            <p className="text-sm font-medium text-ink">No photos filed yet</p>
            <p className="mx-auto mt-1 max-w-sm text-[11.5px] leading-relaxed text-ink-muted">
              Add some above; they appear here once you approve them.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-6">
            {allPhotos.map((it) => (
              <button
                key={it.id}
                onClick={() => onOpenItem(it)}
                title={`${it.title} — ${folderPathString(data.folders, it.folderId)}`}
                className="group relative aspect-square overflow-hidden rounded-xl bg-panel-2 transition hover:brightness-110"
              >
                {it.attachment?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.attachment.url} alt={it.title} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-ink-faint">
                    <Icon.Image width={18} height={18} />
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1 pt-4 text-[10px] leading-tight text-white group-hover:block">
                  <span className="line-clamp-1">{it.title}</span>
                  <span className="line-clamp-1 text-white/60">
                    {folderPathString(data.folders, it.folderId)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )
      ) : tiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-panel/40 px-6 py-14 text-center">
          <Icon.Image width={28} height={28} className="mx-auto mb-3 text-ink-faint" />
          <p className="text-sm font-medium text-ink">No photo folders yet</p>
          <p className="mx-auto mt-1 max-w-sm text-[11.5px] leading-relaxed text-ink-muted">
            Add the people they&apos;re about, or make one yourself with{" "}
            <strong className="text-ink-muted">New folder</strong>.
          </p>
          <button
            onClick={() => setAlbumEdit({ category: null })}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-[13px] font-semibold text-black transition hover:bg-amber-400"
          >
            <Icon.Plus width={15} height={15} /> New folder
          </button>
        </div>
      ) : (
        <>
          {/* The wall's own header: what is here, and the one way to add to it. */}
          <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2 className="text-[15px] font-bold tracking-tight text-ink">Albums</h2>
            <span className="text-[11px] tabular-nums text-ink-faint">
              {tiles.length} {tiles.length === 1 ? "album" : "albums"} &middot; {totalPhotos}{" "}
              {totalPhotos === 1 ? "photo" : "photos"}
              {taggedOccasions > 0 &&
                ` · ${taggedOccasions} tagged ${taggedOccasions === 1 ? "occasion" : "occasions"}`}
            </span>
            <button
              onClick={() => setAlbumEdit({ category: null })}
              className="ml-auto rounded-xl border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:border-amber-400/40 hover:text-ink"
            >
              + New album
            </button>
          </div>
          <BentoGrid
            data-component="@magicui/bento-grid"
            data-standout="album-wall"
            className="auto-rows-[108px] grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
          >
            {wall.map(({ t, span }) => {
              const disabled = !t.folderId;
              const refs = t.category?.refs?.length ?? 0;
              const look = t.folderId ? albumLook(t.folderId) : null;
              const hero = span === "hero";
              const count = t.count === 0 ? "empty" : `${t.count} ${t.count === 1 ? "photo" : "photos"}`;
              return (
                <BentoCard
                  key={t.key}
                  name={t.name}
                  title={t.description}
                  disabled={disabled}
                  onOpen={() => t.folderId && setOpenFolderId(t.folderId)}
                  cta={t.count > 0 ? "Open album" : "Put photos here"}
                  className={
                    SPAN[span] +
                    (hero
                      ? " min-h-[216px] [&_h3]:text-[22px] [&_h3]:tracking-[-0.03em]"
                      : " pl-[104px] sm:pl-[116px]")
                  }
                  background={
                    hero ? (
                      <AlbumCovers covers={look?.covers ?? []} />
                    ) : (
                      <AlbumEdge cover={look?.covers[0]} />
                    )
                  }
                >
                  <span className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                    <span
                      className={
                        "h-1.5 w-1.5 shrink-0 rounded-full " +
                        (look?.updatedAt ? "bg-emerald-400" : "bg-ink-faint/50")
                      }
                    />
                    <span className="truncate">
                      {count}
                      {refs > 0 && ` · ${refs} ref`}
                      {look?.updatedAt
                        ? ` · Updated ${relTime(look.updatedAt)}`
                        : t.description
                          ? ` · ${t.description}`
                          : ""}
                    </span>
                  </span>
                  {look && (look.occasions.length > 0 || look.people.length > 0) && (
                    <span className="flex flex-wrap gap-1.5">
                      {look.occasions.slice(0, hero ? 3 : 1).map((o) => (
                        <span
                          key={o.id}
                          className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10.5px] text-amber-200"
                        >
                          {o.label.toLowerCase()}
                        </span>
                      ))}
                      {look.people.slice(0, hero ? 3 : 1).map((name) => (
                        <span
                          key={name}
                          className="rounded-full border border-[#1a2536] bg-[#0d1320] px-2 py-0.5 text-[10.5px] text-ink-muted"
                        >
                          {name}
                        </span>
                      ))}
                    </span>
                  )}
                  {t.category && (
                    <button
                      onClick={() => setAlbumEdit({ category: t.category })}
                      title={
                        refs > 0
                          ? `Edit “${t.name}” and its reference pictures`
                          : `Teach “${t.name}” with a reference picture`
                      }
                      aria-label={`Edit ${t.name}`}
                      className="pointer-events-auto absolute right-2 top-2 z-30 rounded-md bg-canvas/70 p-1.5 text-ink-faint opacity-0 backdrop-blur transition hover:text-ink group-hover:opacity-100 focus:opacity-100"
                    >
                      <Icon.Edit width={12} height={12} />
                    </button>
                  )}
                </BentoCard>
              );
            })}
          </BentoGrid>
        </>
      )}

      {peopleOpen && (
        <PeopleManager
          data={photos}
          onData={setPhotos}
          onToast={onToast}
          onClose={() => setPeopleOpen(false)}
        />
      )}

      {albumEdit && (
        <AlbumDialog
          photos={photos}
          category={albumEdit.category}
          takenNames={[...photos.categories.map((c) => c.name), ...subFolders.map((f) => f.name)]}
          onSave={saveAlbum}
          onDelete={removeAlbum}
          onClose={() => setAlbumEdit(null)}
        />
      )}

      {settingsOpen && (
        <PhotoSettings
          photos={photos}
          unsortedPath={UNSORTED_PEOPLE_PATH.join(" › ")}
          onChange={(patch) => setPhotos(setSettings(patch))}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

// ----- settings ------------------------------------------------------------

function PhotoSettings({
  photos,
  unsortedPath,
  onChange,
  onClose,
}: {
  photos: PhotosData;
  unsortedPath: string;
  onChange: (patch: Partial<PhotosData["settings"]>) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const configured = driveConfigured();
  const pickerConfigured = drivePickerConfigured();

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[12vh]"
      onClick={onClose}
    >
      <div
        className="animate-fade-in w-full max-w-md rounded-2xl border border-line bg-panel p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300">
            <Icon.Settings width={15} height={15} />
          </span>
          <span className="text-sm font-semibold text-ink">Photo settings</span>
          <button
            onClick={onClose}
            aria-label="Close"
            className="ml-auto rounded-lg p-1 text-ink-faint hover:bg-panel-2 hover:text-ink"
          >
            <Icon.Close width={15} height={15} />
          </button>
        </div>

        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
          Google Drive backup
        </p>
        {!configured ? (
          <p className="rounded-xl border border-line bg-canvas px-3 py-2 text-[11.5px] leading-relaxed text-ink-muted">
            Google Drive isn&apos;t set up on this deployment. Add{" "}
            <code className="text-ink">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> to your site settings and
            redeploy, and the backup button appears.
          </p>
        ) : (
          <>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5">
              <input
                type="checkbox"
                checked={photos.settings.driveBackup}
                onChange={(e) => onChange({ driveBackup: e.target.checked })}
                className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
              />
              <span>
                <span className="block text-[12.5px] font-medium text-ink">
                  Back up to Drive after filing photos
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-muted">
                  Saves into <strong>Ultimate Assistant OS › Photos</strong> in your Drive — the same
                  place the Folders tab backs up to, with every folder and sub-folder in the shape
                  they have here. Dashboard only ever sees files it created or you hand-picked; it
                  cannot read the rest of your Drive.
                </span>
              </span>
            </label>

            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              Nothing is ever deleted from Drive, and a renamed folder moves there instead of being
              copied again. Press <strong className="text-ink-muted">Back up</strong> at the top to
              run it now over everything, including photos filed before you turned this on.
            </p>
            {!pickerConfigured && (
              <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                Adding <code className="text-ink-muted">NEXT_PUBLIC_GOOGLE_API_KEY</code> as well
                turns on the other direction — a <em>From Drive</em> button for picking photos out of
                your Drive. Backing up does not need it.
              </p>
            )}
          </>
        )}

        <p className="mb-1 mt-4 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
          How photos are sorted
        </p>
        <div className="space-y-1">
          {photos.categories.map((c) => (
            <div key={c.id} className="rounded-lg border border-line bg-canvas px-2.5 py-1.5">
              <p className="text-[12px] font-medium text-ink">{c.name}</p>
              <p className="text-[10.5px] leading-relaxed text-ink-muted">{c.description}</p>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
          Rules are tried top to bottom and the first match wins. A photo of people that matches
          nothing goes to <strong>{unsortedPath}</strong> rather than disappearing. Receipts,
          screenshots and documents skip these rules entirely and are filed next to your notes.
        </p>
      </div>
    </div>
  );
}

// ----- gallery -------------------------------------------------------------

/**
 * One photo folder as a wall of thumbnails.
 *
 * Deliberately thin: it renders the same items the folder workspace holds, and
 * the "Open as a folder" button is always there for when you want the sections,
 * notes and to-dos view instead. This is a lens on the data, not a second copy
 * of it.
 */
function Gallery({
  folder,
  items,
  subFolders,
  countIn,
  driveEnabled,
  busy,
  onBack,
  onOpenFolder,
  onOpenItem,
  onOpenWorkspace,
  onBackup,
}: {
  folder: Folder;
  items: Item[];
  subFolders: Folder[];
  countIn: (folderId: string) => number;
  driveEnabled: boolean;
  busy: string | null;
  onBack: () => void;
  onOpenFolder: (folderId: string) => void;
  onOpenItem: (item: Item) => void;
  onOpenWorkspace: () => void;
  onBackup: () => void;
}) {
  const deep = countIn(folder.id);
  const nested = deep - items.length;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
        >
          <Icon.ArrowLeft width={13} height={13} /> Photos
        </button>
        <div className="mr-auto">
          <p className="text-sm font-semibold text-ink">{folder.name}</p>
          <p className="text-[11px] text-ink-muted">
            {items.length} {items.length === 1 ? "photo" : "photos"}
            {nested > 0 && ` · ${nested} more in ${subFolders.length === 1 ? "a sub-folder" : "sub-folders"}`}
          </p>
        </div>
        {driveEnabled && deep > 0 && (
          <button
            onClick={onBackup}
            disabled={Boolean(busy)}
            title="Backs up the whole library, sub-folders and all"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink disabled:opacity-40"
          >
            <Icon.Upload width={13} height={13} /> Back up to Drive
          </button>
        )}
        <button
          onClick={onOpenWorkspace}
          title="Open this as an ordinary Dashboard folder"
          className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
        >
          Open as a folder
        </button>
      </div>

      {busy && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-[11.5px] text-amber-200">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
          {busy}
        </div>
      )}

      {subFolders.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {subFolders.map((f) => (
            <button
              key={f.id}
              onClick={() => onOpenFolder(f.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-panel px-2.5 py-1.5 text-[11.5px] text-ink-muted transition hover:text-ink"
            >
              <Icon.Folder width={13} height={13} className="text-amber-300" />
              {f.name}
              <span className="tabular-nums text-ink-faint">{countIn(f.id)}</span>
            </button>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
          <Icon.Image width={26} height={26} className="mx-auto mb-2 text-ink-faint" />
          <p className="text-sm font-medium text-ink">Nothing here yet</p>
          <p className="mx-auto mt-1 max-w-xs text-[11.5px] leading-relaxed text-ink-muted">
            Photos land here on their own once Dashboard recognises who&apos;s in them.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-6">
          {items.map((it) => (
            <button
              key={it.id}
              onClick={() => onOpenItem(it)}
              title={it.title}
              className="group relative aspect-square overflow-hidden rounded-xl bg-panel-2 transition hover:brightness-110"
            >
              {it.attachment?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.attachment.url} alt={it.title} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-ink-faint">
                  <Icon.Image width={18} height={18} />
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1 pt-4 text-[10px] leading-tight text-white group-hover:block">
                <span className="line-clamp-2">{it.title}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * How wide each tile runs. The strings are written out in full because
 * Tailwind reads the source for class names and never sees a built one.
 *
 * `col-span-1` is on every entry on purpose: the Bento Grid card is
 * `col-span-3` by default (it is built for a landing page where a tile is
 * full width until told otherwise), and tailwind-merge only replaces it when
 * the caller names the same variant.
 */
const SPAN: Record<"hero" | "one" | "two" | "three", string> = {
  hero: "col-span-1 row-span-2 sm:col-span-2",
  one: "col-span-1",
  two: "col-span-1 sm:col-span-2",
  three: "col-span-1 sm:col-span-2 xl:col-span-3",
};

/**
 * The big tile's own pictures: the newest three, laid out the way the album
 * tiles always have been, under a scrim dark enough for the name to sit on
 * them. The slow drift and the hairline running along the top edge are the
 * tile's "small moving graphic" — they stop dead under reduced motion.
 */
function AlbumCovers({ covers }: { covers: string[] }) {
  return (
    <>
      <span
        className={
          "absolute inset-0 grid gap-0.5 bg-canvas " +
          (covers.length > 1 ? "grid-cols-[2.1fr_1fr]" : "grid-cols-1")
        }
      >
        {[0, 1, 2].map((n) =>
          n === 0 || covers[n] ? (
            <span
              key={n}
              className={
                "block overflow-hidden bg-gradient-to-br from-amber-500/15 via-panel-2 to-panel " +
                (n === 0 && covers[1] ? "row-span-2" : n === 0 ? "row-span-3" : "")
              }
            >
              {covers[n] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={covers[n]}
                  alt=""
                  className="h-full w-full object-cover motion-safe:animate-[albumDrift_22s_ease-in-out_infinite]"
                />
              ) : (
                n === 0 && (
                  <span className="flex h-full w-full items-center justify-center text-amber-200/60">
                    <Icon.Image width={26} height={26} />
                  </span>
                )
              )}
            </span>
          ) : null,
        )}
      </span>
      <span className="absolute inset-0 bg-gradient-to-t from-canvas/95 via-canvas/70 to-transparent" />
      <span className="absolute inset-x-0 top-0 h-px overflow-hidden">
        <span className="absolute left-0 top-0 h-px w-1/3 bg-gradient-to-r from-transparent via-amber-300 to-transparent motion-safe:animate-[albumBeam_4.2s_linear_infinite]" />
      </span>
    </>
  );
}

/** A small tile's cover: its newest picture, or a wash that breathes. */
function AlbumEdge({ cover }: { cover?: string }) {
  return (
    <span className="absolute inset-y-0 left-0 w-[104px] overflow-hidden bg-gradient-to-br from-amber-500/12 via-panel-2 to-panel sm:w-[116px]">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="h-full w-full object-cover" />
      ) : (
        <>
          <span className="absolute inset-0 bg-[radial-gradient(60%_60%_at_40%_35%,rgba(251,191,36,0.14),transparent_70%)] motion-safe:animate-[albumBreathe_7s_ease-in-out_infinite]" />
          <span className="relative flex h-full w-full items-center justify-center text-amber-200/50">
            <Icon.Image width={20} height={20} />
          </span>
        </>
      )}
    </span>
  );
}
