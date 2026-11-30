// Demo-mode (USE_MOCKS) file store: what `filesService.upload` "stored" in this tab. Object URLs
// live as long as the page; nothing is persisted.

export interface MockFile {
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** key (`mock/<kind>/<id>`) → the uploaded file. */
export const mockFiles = new Map<string, MockFile>();

/** userId → avatar URL uploaded in this tab (`mockAvatarFor` / `setMockAvatar`, which notifies). */
const mockAvatars = new Map<string, string>();

const avatarListeners = new Set<() => void>();

/** Subscribe to demo avatar changes (`useSyncExternalStore`); returns the unsubscribe. */
export function subscribeMockAvatars(listener: () => void): () => void {
  avatarListeners.add(listener);
  return () => {
    avatarListeners.delete(listener);
  };
}

function notifyAvatarListeners(): void {
  for (const listener of avatarListeners) listener();
}

/** Stores `userId`'s demo avatar and re-renders every view showing it. */
export function setMockAvatar(userId: string, url: string): void {
  mockAvatars.set(userId, url);
  notifyAvatarListeners();
}

let sampleDocumentUrl: string | null = null;

/** Minimal one-page PDF, opened for demo documents that were never uploaded in this tab. */
const SAMPLE_PDF =
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
  "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\n" +
  "trailer<</Root 1 0 R>>\n%%EOF";

/**
 * `URL.createObjectURL` where it exists (browsers), else a `data:` URL (node tests, odd runtimes):
 * `fallback`, or an empty one of `mimeType`.
 */
export function objectUrlFor(blob: Blob, mimeType: string, fallback?: string): string {
  if (typeof URL.createObjectURL === "function") return URL.createObjectURL(blob);
  return fallback ?? `data:${mimeType || "application/octet-stream"},`;
}

/**
 * A URL for the sample PDF. A `blob:` URL when possible: browsers block top-level navigation to
 * `data:` URLs, so `window.open` needs the object URL.
 */
export function sampleDocumentUrlFor(): string {
  if (sampleDocumentUrl === null) {
    sampleDocumentUrl = objectUrlFor(
      new Blob([SAMPLE_PDF], { type: "application/pdf" }),
      "application/pdf",
      `data:application/pdf,${encodeURIComponent(SAMPLE_PDF)}`,
    );
  }
  return sampleDocumentUrl;
}

/** The avatar uploaded for `userId` in this tab, else `null`. */
export function mockAvatarFor(userId: string): string | null {
  return mockAvatars.get(userId) ?? null;
}

/** Releases a `blob:` URL (no-op for other URLs or without `URL.revokeObjectURL`). */
export function revokeObjectUrl(url: string): void {
  if (url.startsWith("blob:") && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(url);
  }
}

/** Test hook: forget every demo upload (and release their object URLs). */
export function resetMockFiles(): void {
  for (const file of mockFiles.values()) revokeObjectUrl(file.url);
  if (sampleDocumentUrl !== null) revokeObjectUrl(sampleDocumentUrl);
  mockFiles.clear();
  mockAvatars.clear();
  sampleDocumentUrl = null;
  notifyAvatarListeners();
}
