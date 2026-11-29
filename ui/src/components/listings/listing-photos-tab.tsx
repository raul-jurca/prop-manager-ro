import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Image as ImageIcon, Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  useDeleteListingPhoto,
  usePendingPhotoDeletes,
  usePendingPhotoUploadCount,
  useUploadListingPhotos,
} from "@/hooks/queries/use-files";
import { emptyPhotoSlots } from "@/lib/listing-form";
import { fileErrorMessage } from "@/lib/mutation-errors";
import {
  MAX_LISTING_PHOTOS,
  UploadRejectedError,
  acceptAttr,
  validateUpload,
} from "@/lib/upload-rules";
import { cn } from "@/lib/utils";

export interface EditorPhoto {
  id: string;
  url: string;
}

/**
 * The listing editor's photo grid: the photos, then "add" tiles that open a multi-file picker.
 * Uploads and deletes go through the files hooks (demo mode: the mock store); the parent only
 * hears about them to update demo state (`onUploaded` / `onRemoved`) — in real mode the photos
 * come back with the refetched listing.
 */
export function ListingPhotosTab({
  listingId,
  photos,
  requiredCount,
  locked,
  onUploaded,
  onRemoved,
}: {
  listingId: string;
  /** In display order. */
  photos: readonly EditorPhoto[];
  requiredCount: number;
  locked: boolean;
  onUploaded?: (urls: string[]) => void;
  onRemoved?: (photoId: string) => void;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [toRemove, setToRemove] = useState<EditorPhoto | null>(null);
  const uploadMutation = useUploadListingPhotos(listingId);
  const deleteMutation = useDeleteListingPhoto(listingId);

  // Read from the mutation cache, not this component's observers: a batch or delete started before
  // a tab switch (which unmounts this tab) is still shown, and several deletes can be in flight.
  const uploadingCount = usePendingPhotoUploadCount(listingId);
  const removingIds = usePendingPhotoDeletes(listingId);
  const emptySlots = emptyPhotoSlots(photos.length + uploadingCount);
  const busy = locked || uploadingCount > 0;

  async function uploadFiles(selected: File[]) {
    const valid = selected.filter((file) => {
      const verdict = validateUpload("photo", file);
      if (verdict.ok) return true;
      toast.error(file.name, {
        description: fileErrorMessage(new UploadRejectedError("photo", verdict.reason), t),
      });
      return false;
    });
    const room = MAX_LISTING_PHOTOS - photos.length - uploadingCount;
    if (valid.length > room) {
      toast.warning(t("agent.editor.photos.limitReached", { max: MAX_LISTING_PHOTOS }));
    }
    const files = valid.slice(0, Math.max(0, room));
    if (files.length === 0) return;

    let outcomes;
    try {
      outcomes = await uploadMutation.mutateAsync(files);
    } catch (error) {
      toast.error(fileErrorMessage(error, t));
      return;
    }
    const urls: string[] = [];
    for (const outcome of outcomes) {
      if (outcome.status === "uploaded") urls.push(outcome.result.url);
      else if (outcome.status === "failed") {
        toast.error(outcome.file.name, { description: fileErrorMessage(outcome.error, t) });
      }
    }
    if (urls.length > 0) {
      onUploaded?.(urls);
      toast.success(t("agent.editor.photos.uploadedCount", { count: urls.length }));
    }
  }

  function confirmRemove() {
    if (!toRemove) return;
    const { id } = toRemove;
    setToRemove(null);
    // `mutateAsync` settles even if this tab unmounts meanwhile (per-call `mutate` callbacks don't).
    deleteMutation.mutateAsync(id).then(
      () => onRemoved?.(id),
      (error: unknown) => toast.error(fileErrorMessage(error, t)),
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {uploadingCount > 0
            ? t("agent.editor.photos.uploadingCount", { count: uploadingCount })
            : t("agent.editor.photos.uploadHint", { count: requiredCount })}
        </p>
        <span className="text-sm font-medium tabular-nums">
          {photos.length} / {requiredCount}
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={acceptAttr("photo")}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          // Reset so picking the same file again still fires `change`.
          e.target.value = "";
          if (files.length > 0) void uploadFiles(files);
        }}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {photos.map((photo, idx) => {
          const removing = removingIds.includes(photo.id);
          return (
            <button
              key={photo.id}
              type="button"
              disabled={locked || removing}
              onClick={() => setToRemove(photo)}
              className={cn(
                "group relative block w-full aspect-[4/3] rounded-lg overflow-hidden",
                locked ? "cursor-default" : "cursor-pointer",
              )}
            >
              <img
                src={photo.url}
                alt={t("agent.editor.photos.altPhoto", { n: idx + 1 })}
                className={cn("w-full h-full object-cover", removing && "opacity-50")}
              />
              {removing ? (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-white" />
                </div>
              ) : (
                !locked && (
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                    <span className="opacity-0 group-hover:opacity-100 text-white text-xs font-medium">
                      {t("agent.editor.photos.clickToRemove")}
                    </span>
                  </div>
                )
              )}
            </button>
          );
        })}

        {Array.from({ length: uploadingCount }, (_, idx) => (
          <div
            key={`uploading-${idx}`}
            className="w-full aspect-[4/3] rounded-lg border-2 border-dashed border-primary/40 bg-primary/5 flex items-center justify-center"
          >
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ))}

        {Array.from({ length: emptySlots }, (_, idx) => (
          <button
            key={`empty-${idx}`}
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "w-full aspect-[4/3] rounded-lg border-2 border-dashed border-muted-foreground/30 transition-colors",
              busy ? "cursor-not-allowed opacity-60" : "hover:border-primary hover:bg-primary/5",
            )}
          >
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <ImageIcon className="h-6 w-6" />
              <span className="text-xs">
                {idx === 0 ? t("agent.editor.photos.addPhotos") : t("agent.editor.photos.addPhoto")}
              </span>
            </div>
          </button>
        ))}
      </div>

      {photos.length >= MAX_LISTING_PHOTOS && (
        <p className="text-xs text-muted-foreground">
          {t("agent.editor.photos.limitReached", { max: MAX_LISTING_PHOTOS })}
        </p>
      )}

      <AlertDialog open={toRemove !== null} onOpenChange={(open) => !open && setToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agent.editor.photos.removeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("agent.editor.photos.removeConfirm")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRemove}>
              {t("agent.editor.photos.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
