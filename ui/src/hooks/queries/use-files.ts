import { useCallback } from "react";
import {
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { filesService } from "@/services/files.service";
import { listingKeys } from "@/hooks/queries/use-listings";
import { brandingKeys } from "@/hooks/queries/use-branding";
import { orgKeys } from "@/hooks/queries/use-organizations";
import { apiErrorCode } from "@/lib/api-errors";
import { ApiError } from "@/lib/api-client";
import { useAuthSession } from "@/lib/auth-context";
import { applyUploadedBrandingImage, type BrandingImageKind } from "@/lib/tenant-branding";
import { UploadRejectedError } from "@/lib/upload-rules";
import type { TenantBranding } from "@/types/tenant-branding.types";
import type { CommitResponse, DocumentKind } from "@/types/file.types";

/** Result of one file of a multi-file upload. */
export type FileUploadOutcome =
  | { file: File; status: "uploaded"; result: CommitResponse }
  | { file: File; status: "failed"; error: unknown }
  /** Not attempted: an earlier file hit an error that would fail every file. */
  | { file: File; status: "skipped" };

/**
 * An error that is not about one file — storage off, not signed in / not allowed, listing gone,
 * listing full — so the remaining files of the batch are skipped instead of failing one by one.
 */
export function isBatchFatalUploadError(err: unknown): boolean {
  if (err instanceof UploadRejectedError) return err.reason === "limit";
  const code = apiErrorCode(err);
  if (code === "STORAGE_NOT_CONFIGURED") return true;
  // The storage PUT's own status (e.g. an expired signature → 403) is about that one file.
  if (code === "UPLOAD_FAILED") return false;
  return (
    err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)
  );
}

/**
 * Uploads `files` one after the other (not in parallel, so the server-assigned photo positions
 * follow the selection order) and reports every file; a batch-fatal error skips the rest.
 */
export async function uploadSequentially(
  files: readonly File[],
  uploadOne: (file: File) => Promise<CommitResponse>,
): Promise<FileUploadOutcome[]> {
  const outcomes: FileUploadOutcome[] = [];
  let fatal = false;
  for (const file of files) {
    if (fatal) {
      outcomes.push({ file, status: "skipped" });
      continue;
    }
    try {
      outcomes.push({ file, status: "uploaded", result: await uploadOne(file) });
    } catch (error) {
      outcomes.push({ file, status: "failed", error });
      fatal = isBatchFatalUploadError(error);
    }
  }
  return outcomes;
}

/**
 * Photos / documents are part of the detail; the checklist moves with them (no save needed).
 * The detail key is a prefix of `listingKeys.checklist(id)`, so this refetches both. Returned so
 * the mutation stays pending until the refetch lands (the editor never shows a gap).
 */
function invalidateListingFiles(qc: QueryClient, listingId: string) {
  return qc.invalidateQueries({ queryKey: listingKeys.detail(listingId) });
}

/**
 * Mutation keys of the listing photo mutations. They let a remounted view (e.g. the editor's
 * Photos tab after a tab switch) still see the batches / deletes that are in flight.
 */
export const listingFileMutationKeys = {
  uploadPhotos: (listingId: string) => ["files", "listing", listingId, "upload-photos"] as const,
  deletePhoto: (listingId: string) => ["files", "listing", listingId, "delete-photo"] as const,
};

/** Photos of a listing, sequentially; resolves to one outcome per file (partial failures included). */
export function useUploadListingPhotos(listingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: listingFileMutationKeys.uploadPhotos(listingId),
    mutationFn: (files: readonly File[]) =>
      uploadSequentially(files, (file) => filesService.upload({ kind: "photo", listingId, file })),
    onSettled: () => invalidateListingFiles(qc, listingId),
  });
}

/** One listing document (upsert by kind — a new file replaces the previous one). */
export function useUploadListingDocument(listingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentKind, file }: { documentKind: DocumentKind; file: File }) =>
      filesService.upload({ kind: "document", listingId, documentKind, file }),
    onSuccess: () => invalidateListingFiles(qc, listingId),
  });
}

export function useDeleteListingPhoto(listingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: listingFileMutationKeys.deletePhoto(listingId),
    mutationFn: (photoId: string) => filesService.deleteListingPhoto(listingId, photoId),
    onSuccess: () => invalidateListingFiles(qc, listingId),
  });
}

/** The variables of every pending mutation under `mutationKey` (in-flight work, across remounts). */
function usePendingVariables<T>(mutationKey: readonly unknown[]): T[] {
  return useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (m) => m.state.variables as T,
  });
}

/** How many photo files of the listing are being uploaded right now (every pending batch). */
export function usePendingPhotoUploadCount(listingId: string): number {
  const batches = usePendingVariables<readonly File[]>(
    listingFileMutationKeys.uploadPhotos(listingId),
  );
  return batches.reduce((n, files) => n + files.length, 0);
}

/** Ids of the listing photos whose delete is in flight (all of them, not only the latest). */
export function usePendingPhotoDeletes(listingId: string): string[] {
  return usePendingVariables<string>(listingFileMutationKeys.deletePhoto(listingId));
}

/**
 * Signs a private document's key and opens it in a new tab. Call `download(key, { onError })` from
 * the click handler: the tab is opened synchronously (inside the user gesture, so popup blockers
 * allow it) and pointed at the signed URL once it arrives; it is closed again on failure.
 */
export function useDownloadDocument() {
  const mutation = useMutation({
    mutationFn: (key: string) => filesService.presignDownload(key),
  });
  const { mutate } = mutation;
  const download = useCallback(
    (key: string, options?: { onError?: (err: unknown) => void }) => {
      const tab = window.open("", "_blank");
      if (tab) tab.opener = null;
      mutate(key, {
        onSuccess: ({ url }) => {
          if (tab) tab.location.href = url;
          else window.open(url, "_blank", "noopener");
        },
        onError: (err) => {
          tab?.close();
          options?.onError?.(err);
        },
      });
    },
    [mutate],
  );
  return { ...mutation, download };
}

/** Mutation keys of the branding / avatar uploads (in-flight state that survives a remount). */
const brandingUploadKey = (orgId: string) => ["files", "branding", orgId] as const;
const avatarUploadKey = ["files", "avatar"] as const;

/**
 * Org logo / login image. The commit persists the URL at once, so on success only that field of
 * the cached org branding is patched (an invalidation would refetch and reset the editor's other
 * unsaved draft fields); the slug entries and the organizations (`SystemOrganization.branding`)
 * are invalidated. `orgId` is also sent as `?organizationId=` (the sysadmin editor).
 */
export function useUploadBrandingImage(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: brandingUploadKey(orgId),
    mutationFn: ({ kind, file }: { kind: BrandingImageKind; file: File }) =>
      filesService.upload({ kind, organizationId: orgId, file }),
    onSuccess: ({ url }, { kind }) => {
      qc.setQueryData<TenantBranding>(brandingKeys.byOrg(orgId), (old) =>
        old ? applyUploadedBrandingImage(old, kind, url) : old,
      );
      qc.invalidateQueries({ queryKey: ["branding", "slug"] });
      qc.invalidateQueries({ queryKey: orgKeys.all });
    },
  });
}

/** The branding image kinds of `orgId` being uploaded right now. */
export function usePendingBrandingUploads(orgId: string): BrandingImageKind[] {
  return usePendingVariables<{ kind: BrandingImageKind }>(brandingUploadKey(orgId)).map(
    (v) => v.kind,
  );
}

/**
 * A user's avatar; refreshes the user lists, and the session user when it is the caller's own
 * (demo mode: the mock avatar store notifies `useUserAvatarUrl` instead).
 */
export function useUploadAvatar() {
  const qc = useQueryClient();
  const { currentUser, refreshSession } = useAuthSession();
  return useMutation({
    mutationKey: avatarUploadKey,
    mutationFn: ({ userId, file }: { userId: string; file: File }) =>
      filesService.upload({ kind: "avatar", userId, file }),
    onSuccess: async (_result, { userId }) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      if (userId === currentUser?.id) await refreshSession();
    },
  });
}

/** Whether an avatar upload for `userId` is in flight (also after a remount). */
export function useIsAvatarUploading(userId: string): boolean {
  return usePendingVariables<{ userId: string }>(avatarUploadKey).some((v) => v.userId === userId);
}
