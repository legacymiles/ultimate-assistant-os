// What the app needs from Drive. google.ts does it for real, fake.ts for the
// sample preview. Only `drive.file`: the app sees nothing it did not make.

export type DriveErrorKind = "needs_signin" | "full" | "not_found" | "rate" | "unreachable" | "refused";
export class DriveError extends Error {
  constructor(public kind: DriveErrorKind, message: string) {
    super(message);
    this.name = "DriveError";
  }
}

export interface DriveFile {
  id: string;
  name: string;
  size: number;
  sha256: string | null;
  md5: string | null;
  trashed: boolean;
  /** Folder ids it sits in, as far as this app can see. */
  parents: string[];
}
export interface SignIn { refreshToken: string | null; accessToken: string; expiresIn: number; scopes: string[]; sub: string; email: string }
export interface Quota { limit: number | null; used: number; trash: number }
export interface NewUpload { name: string; mime: string; bytes: number; parent: string; appProperties: Record<string, string> }
/** Where a resumable upload stands. `gone` = the link has expired; start again. */
export type UploadStatus = { state: "open"; offset: number } | { state: "done"; file: DriveFile } | { state: "gone" };

export interface DriveApi {
  authUrl(o: { redirectUri: string; state: string; challenge: string }): string;
  exchangeCode(o: { code: string; verifier: string; redirectUri: string }): Promise<SignIn>;
  refresh(refreshToken: string): Promise<{ accessToken: string; expiresIn: number }>;
  revoke(token: string): Promise<boolean>;
  quota(token: string): Promise<Quota>;
  findFolder(token: string, key: string): Promise<string | null>;
  createFolder(token: string, name: string, parent: string | null, key: string): Promise<string>;
  /** Opens a resumable upload for the browser at `origin` and returns its one-file link. */
  startUpload(token: string, file: NewUpload, origin: string): Promise<string>;
  uploadStatus(url: string, total: number): Promise<UploadStatus>;
  /** Server-side sending, for small files that are already on the server. */
  putPiece(url: string, piece: Uint8Array, start: number, total: number): Promise<UploadStatus>;
  get(token: string, fileId: string): Promise<DriveFile | null>;
  setTrashed(token: string, fileId: string, trashed: boolean): Promise<void>;
  /** The bytes, streaming, with `range` passed through. */
  media(token: string, fileId: string, range: string | null): Promise<Response>;
}
