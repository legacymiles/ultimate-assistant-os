// ---------------------------------------------------------------------------
// Images & Videos ("Shoebox"): the shared contract.
//
// Row types mirror supabase/migrations/20261230100*.sql exactly (snake_case).
// View types (camelCase) are what the routes under /api/images-videos return.
// Routes never return a Row: sealed columns and upload links must not leak.
// The route list and rules: docs/superpowers/specs/images-and-videos/API_CONTRACT.md
// ---------------------------------------------------------------------------

export type MediaKind = "photo" | "video";
export type PileKind = "person" | "event" | "meme" | "cooking" | "place" | "screenshot" | "other";
export type WordKind = "person" | "event" | "holiday" | "place" | "thing";
export type PreviewVariant = "thumb" | "poster" | "strip";
export type DriveState = "ready" | "full" | "needs_signin" | "paused" | "disconnected";
export type LocationState = "uploaded" | "verified" | "mismatch" | "missing" | "unreachable" | "superseded";
export type PhoneState = "unknown" | "on_phone" | "safe" | "asked" | "gone";
export type UploadState = "open" | "paused" | "finishing" | "done" | "expired" | "failed";
export type JobKind = "transcribe" | "review_copy" | "transit_to_drive";

// ----- rows -----------------------------------------------------------------

export interface AccountRow {
  user_id: string;
  created_at: string;
  face_grouping_at: string | null;
  face_notice_version: number | null;
  minors_attested_at: string | null;
  caretaker_on: boolean;
  reserve_bytes: number;
  migrated_at: string | null;
  migration_report: unknown | null;
}

interface Owned { id: string; user_id: string; created_at: string }

export interface FileRow extends Owned {
  kind: MediaKind;
  name: string;
  mime: string;
  bytes: number;
  sha256: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  taken_at: string | null;
  taken_at_source: "exif" | "phone" | "file" | "typed";
  place: string | null;
  source: "phone" | "upload" | "room" | "legacy";
  room_id: string | null;
  uploaded_by: string | null;
  approved_at: string | null;
  device_ref: string | null;
  phone_state: PhoneState;
  phash: string | null;
  sharpness: number | null;
  duplicate_of: string | null;
  extra_decision: "keep" | "remove" | null;
  legacy_item_id: string | null;
  trashed_at: string | null;
}
export interface PreviewRow { media_id: string; variant: PreviewVariant; user_id: string; created_at: string; bucket: string; object_key: string; mime: string; bytes: number; width: number | null; height: number | null }
export interface DriveRow extends Owned { position: number; google_sub: string; email: string; label: string | null; refresh_token_sealed: string | null; scopes: string; root_folder_id: string | null; limit_bytes: number | null; used_bytes: number | null; trash_bytes: number | null; measured_at: string | null; state: DriveState; last_error: string | null }
export interface LocationRow extends Owned { media_id: string; drive_id: string; role: "original" | "review"; drive_file_id: string; folder_id: string; folder_path: string; bytes: number; sha256: string | null; md5: string | null; state: LocationState; verified_at: string | null; last_checked_at: string | null; last_error: string | null }
export interface PileRow extends Owned { kind: PileKind; label: string; identity_id: string | null; suggested_album_id: string | null; state: "open" | "approved" | "dismissed"; count: number }
export interface PileItemRow { pile_id: string; media_id: string; user_id: string; created_at: string; confidence: number | null; removed_at: string | null }
export interface ApprovalRow extends Owned { pile_id: string | null; album_id: string | null; media_ids: string[]; action: "approve" | "undo"; by_user_id: string }
export interface AlbumRow extends Owned { name: string; kind: PileKind; identity_id: string | null; cover_media_id: string | null; legacy_category_id: string | null; position: number }
export interface AlbumItemRow { album_id: string; media_id: string; user_id: string; created_at: string; approval_id: string }
export interface SignatureRow extends Owned { identity_id: string; media_id: string | null; model: string; signature_sealed: string; source: "profile_ref" | "named_pile" | "confirmed" }
export interface WordRow extends Owned { media_id: string; word: string; label: string; kind: WordKind; source: "typed" | "spoken" | "suggested"; state: "suggested" | "kept" | "removed"; identity_id: string | null; confidence: number | null }
export interface NoteRow extends Owned { media_id: string; body: string; source: "typed" | "spoken"; audio_key: string | null }
export interface TranscriptRow extends Owned { media_id: string; start_ms: number; end_ms: number; body: string; lang: string | null; engine: string; edited_at: string | null }
export interface RoomRow extends Owned { name: string; client_ref: string | null; state: "open" | "archived"; allow_upload: boolean; allow_download: boolean }
export interface MemberRow extends Owned { room_id: string; member_user_id: string; email: string; role: "viewer" | "reviewer"; recognition_agreed_at: string | null; recognition_notice_version: number | null; revoked_at: string | null }
export interface InviteRow extends Owned { room_id: string; email: string; token_hash: string; expires_at: string; claimed_by: string | null; claimed_at: string | null; revoked_at: string | null }
export interface VersionRow extends Owned { room_id: string; cut_name: string; number: number; media_id: string; note: string | null; state: "draft" | "shared" | "approved" | "changes" }
export interface CommentRow extends Owned { room_id: string; version_id: string; author_user_id: string; author_name: string; at_ms: number; body: string; parent_id: string | null; resolved_at: string | null }
export interface RoomApprovalRow extends Owned { room_id: string; version_id: string; by_user_id: string; decision: "approved" | "changes"; note: string | null }
export interface UploadRow extends Owned { uploaded_by: string; media_id: string; drive_id: string; session_uri_sealed: string; origin: string; bytes_total: number; bytes_confirmed: number; fingerprint: string; state: UploadState; expires_at: string; last_error: string | null }
export interface JobRow extends Owned { media_id: string; kind: JobKind; runner: "pc" | "worker"; state: "queued" | "leased" | "done" | "failed"; lease_until: string | null; attempts: number; last_error: string | null }
export interface CaretakerRunRow extends Owned { started_at: string; finished_at: string | null; state: "running" | "ok" | "attention" | "failed"; cursor: unknown | null; checked: number; verified: number; repaired: number; problems: number; summary: string | null }
export interface CaretakerActionRow extends Owned { run_id: string; media_id: string | null; drive_id: string | null; action: string; result: "ok" | "fixed" | "problem"; detail: string | null }

/** Every table, by the name the repo takes. */
export interface Tables {
  media_accounts: AccountRow;
  media_files: FileRow;
  media_previews: PreviewRow;
  media_drives: DriveRow;
  media_locations: LocationRow;
  media_piles: PileRow;
  media_pile_items: PileItemRow;
  media_approvals: ApprovalRow;
  media_albums: AlbumRow;
  media_album_items: AlbumItemRow;
  media_face_signatures: SignatureRow;
  media_words: WordRow;
  media_notes: NoteRow;
  media_transcripts: TranscriptRow;
  media_rooms: RoomRow;
  media_room_members: MemberRow;
  media_room_invites: InviteRow;
  media_room_versions: VersionRow;
  media_room_comments: CommentRow;
  media_room_approvals: RoomApprovalRow;
  media_upload_sessions: UploadRow;
  media_jobs: JobRow;
  media_caretaker_runs: CaretakerRunRow;
  media_caretaker_actions: CaretakerActionRow;
}
export type TableName = keyof Tables;

// ----- views (what routes return) -------------------------------------------

/** holder = has their own shoebox · guest = only rooms they were invited to · stranger = signed in, not invited. */
export type Role = "holder" | "guest" | "stranger" | "signed_out";

export interface Me {
  role: Role;
  /** True in the local preview with no accounts configured: data is a sample, kept in a local file. */
  sample: boolean;
  name: string | null;
  email: string | null;
  settings: { faceGrouping: boolean; minorsAttested: boolean; caretakerOn: boolean; reserveBytes: number } | null;
  /** What is connected on the server. A false here means the page says so in plain words. */
  ready: { drive: boolean; seal: boolean; pc: boolean };
  counts: { waiting: number; piles: number; albums: number; files: number; extras: number; safeOnPhone: number; drives: number };
  rooms: { id: string; name: string }[];
}

export interface FileView {
  id: string;
  kind: MediaKind;
  name: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  takenAt: string | null;
  place: string | null;
  /** /api/images-videos/preview/<id>/<thumb|poster>, or null when no preview exists. */
  preview: string | null;
  /** Human caption: "Brandy, Dec 2026". */
  caption: string;
  safe: "waiting" | "uploading" | "in_drive" | "checked" | "problem";
}

export interface WordView { id: string; label: string; kind: WordKind; source: WordRow["source"]; state: "suggested" | "kept" }
export interface NoteView { id: string; body: string; source: "typed" | "spoken"; audio: string | null; at: string }
export interface Receipt {
  driveId: string; driveName: string; folderPath: string; bytes: number;
  state: LocationState; checkedAt: string | null; openUrl: string; error: string | null;
}
export interface FileDetail extends FileView {
  words: WordView[];
  notes: NoteView[];
  albums: { id: string; name: string }[];
  roomId: string | null;
  receipt: Receipt | null;
  transcript: { id: string; startMs: number; endMs: number; body: string }[];
  /** Only for video. waiting_pc = the owner's PC has not listened yet. */
  listening: "none" | "waiting_pc" | "working" | "done" | "failed";
}

export interface PileView { id: string; kind: PileKind; label: string; identityId: string | null; named: boolean; count: number; faces: FileView[]; createdAt: string }
export interface PileDetail extends PileView { items: (FileView & { confidence: number | null })[]; removed: FileView[]; suggestedAlbumId: string | null }
export interface AlbumView { id: string; name: string; kind: PileKind; identityId: string | null; count: number; cover: FileView | null }
export interface AlbumDetail extends AlbumView { items: FileView[]; nextCursor: string | null }

export interface FindHit { file: FileView; why: string; atMs: number | null; line: string | null }
export interface FindResult { q: string; chips: { id: string; label: string; count: number }[]; hits: FindHit[]; nearest: { label: string; count: number }[] }

export interface DriveView { id: string; name: string; email: string; position: number; state: DriveState; usedBytes: number | null; limitBytes: number | null; measuredAt: string | null; isNext: boolean; error: string | null; files: number }
export interface UploadView { id: string; mediaId: string; roomId: string | null; name: string; bytesTotal: number; bytesConfirmed: number; state: UploadState; driveName: string; expiresAt: string; fingerprint: string; error: string | null }
export interface CaretakerView {
  on: boolean; last: { at: string; state: CaretakerRunRow["state"]; checked: number; repaired: number; problems: number; summary: string } | null;
  /** True when no round has finished for 26 hours. */
  missed: boolean;
  log: { id: string; at: string; text: string; result: CaretakerActionRow["result"] }[];
}
export interface CleanupView { doubles: { keep: FileView; extras: FileView[]; canRemove: boolean }[]; blurry: FileView[]; removableBytes: number; bin: FileView[] }
export interface PhoneView { safe: FileView[]; bytes: number; waiting: number; byHand: number; shortcutUrl: string | null }

export interface RoomView { id: string; name: string; state: "open" | "archived"; clips: number; bytes: number; versions: number; openNotes: number; approved: boolean; invited: string[]; cover: FileView | null }
export interface CommentView { id: string; by: string; mine: boolean; atMs: number; body: string; parentId: string | null; done: boolean; at: string }
export interface VersionView { id: string; cutName: string; number: number; state: VersionRow["state"]; note: string | null; file: FileView; comments: CommentView[] }
export interface RoomDetail extends RoomView { allowUpload: boolean; allowDownload: boolean; recognition: boolean; members: { id: string; email: string; role: MemberRow["role"]; since: string }[]; invites: { id: string; email: string; expiresAt: string }[]; versionList: VersionView[]; footage: FileView[]; folderPath: string }
/** The whitelisted view a client gets: no emails, no Drive names, no other files. */
export interface GuestRoom { id: string; name: string; from: string; allowUpload: boolean; allowDownload: boolean; canReview: boolean; recognition: boolean; versions: VersionView[]; footage: FileView[] }

/** Every error body. `button` names the way out; the UI must render it. */
export interface ApiError { error: string; code: string; button?: { label: string; href?: string; action?: string } }

// ----- what the device sends after sorting ------------------------------------

export interface NewFile {
  /** Made by the device, so a retried request adds nothing twice. */
  id: string;
  kind: MediaKind; name: string; mime: string; bytes: number;
  width: number | null; height: number | null; durationMs: number | null;
  takenAt: string | null; takenAtSource: FileRow["taken_at_source"];
  phash: string | null; sharpness: number | null; duplicateOf: string | null;
  source: FileRow["source"]; deviceRef: string | null; roomId?: string | null;
  /** data: URL, WebP or JPEG. Thumb ≤ 40 KB, poster + strip ≤ 120 KB together. */
  previews: { variant: PreviewVariant; dataUrl: string; width: number; height: number }[];
  words: { label: string; kind: WordKind; confidence: number }[];
}
export interface NewPile { id: string; kind: PileKind; label: string; identityId: string | null; items: { mediaId: string; confidence: number }[] }
