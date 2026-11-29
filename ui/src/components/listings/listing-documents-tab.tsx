import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { CheckCircle2, FileText, Loader2, Upload, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useDownloadDocument, useUploadListingDocument } from "@/hooks/queries/use-files";
import { formatDate } from "@/lib/format-date";
import {
  REQUIRED_DOCS,
  requiredDocsProgress,
  type FormState,
  type UploadedDocument,
} from "@/lib/listing-form";
import { fileErrorMessage } from "@/lib/mutation-errors";
import {
  UploadRejectedError,
  acceptAttr,
  allowedTypesLabel,
  documentKindFromKey,
  formatFileSize,
  maxUploadMb,
  validateUpload,
} from "@/lib/upload-rules";

/**
 * The listing editor's documents: one row per `REQUIRED_DOCS` entry with upload / replace (a file
 * picker dialog) and download. Uploads go through the files hooks (demo mode: the mock store); the
 * parent hears about them only to update demo state (`onUploaded`) — in real mode the document
 * comes back with the refetched listing.
 */
export function ListingDocumentsTab({
  listingId,
  documents,
  locked,
  onUploaded,
}: {
  listingId: string;
  documents: FormState["documents"];
  locked: boolean;
  onUploaded?: (docKey: string, doc: UploadedDocument) => void;
}) {
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  // The key outlives `dialogOpen` so the title does not blank while the dialog animates out.
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const uploadMutation = useUploadListingDocument(listingId);
  const downloadMutation = useDownloadDocument();

  const { uploaded: uploadedReq, total: totalReq } = requiredDocsProgress(documents);
  const targetName = uploadKey ? t(`agent.editor.documents.items.${uploadKey}`) : "";
  const downloadingKey = downloadMutation.isPending ? downloadMutation.variables : undefined;

  function openDialog(docKey: string) {
    setUploadKey(docKey);
    setFile(null);
    setDialogOpen(true);
  }

  function closeDialog() {
    if (!uploadMutation.isPending) setDialogOpen(false);
  }

  function pickFile(picked: File | undefined) {
    if (!picked) return;
    const verdict = validateUpload("document", picked);
    if (!verdict.ok) {
      toast.error(fileErrorMessage(new UploadRejectedError("document", verdict.reason), t));
      return;
    }
    setFile(picked);
  }

  function confirmUpload() {
    const documentKind = uploadKey ? documentKindFromKey(uploadKey) : null;
    if (!uploadKey || !documentKind || !file) return;
    uploadMutation.mutate(
      { documentKind, file },
      {
        onSuccess: ({ key }) => {
          onUploaded?.(uploadKey, {
            fileName: file.name,
            uploadedAt: new Date().toISOString(),
            key,
            sizeBytes: file.size,
          });
          toast.success(t("agent.editor.documents.uploadedToast"));
          setDialogOpen(false);
        },
        // The dialog stays open with the chosen file, so the agent can retry.
        onError: (error) => toast.error(fileErrorMessage(error, t)),
      },
    );
  }

  function download(key: string) {
    downloadMutation.download(key, {
      onError: (error) => toast.error(fileErrorMessage(error, t)),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-4">
        <div>
          <div className="text-sm font-medium">{t("agent.editor.documents.progressTitle")}</div>
          <div className="text-xs text-muted-foreground">
            {t("agent.editor.documents.progressHint", { uploaded: uploadedReq, total: totalReq })}
          </div>
        </div>
        <div className="w-48">
          <Progress value={(uploadedReq / totalReq) * 100} />
        </div>
      </div>

      <div className="space-y-3">
        {REQUIRED_DOCS.map((doc) => {
          const uploaded = documents[doc.key];
          return (
            <div
              key={doc.key}
              className="rounded-lg border bg-card p-4 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <FileText className="h-5 w-5 mt-0.5 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">
                      {t(`agent.editor.documents.items.${doc.key}`)}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        doc.required
                          ? "text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 bg-red-50"
                          : "text-muted-foreground"
                      }
                    >
                      {doc.required ? t("common.required") : t("common.optional")}
                    </Badge>
                    {uploaded ? (
                      <Badge
                        variant="outline"
                        className="text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 gap-1"
                      >
                        <CheckCircle2 className="h-3 w-3" /> {t("agent.editor.documents.uploaded")}
                      </Badge>
                    ) : (
                      <DocumentMissingBadge label={t("agent.editor.documents.missing")} />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t(`agent.editor.documents.items.${doc.key}Desc`)}
                  </p>
                  {uploaded && (
                    <div className="text-xs text-muted-foreground mt-1.5 break-all">
                      {t("agent.editor.documents.fileMeta", {
                        file: uploaded.fileName,
                        date: formatDate(uploaded.uploadedAt, i18n.language),
                      })}{" "}
                      ·{" "}
                      <button
                        type="button"
                        onClick={() => download(uploaded.key)}
                        disabled={downloadingKey === uploaded.key}
                        className="text-primary hover:underline disabled:opacity-60 disabled:no-underline"
                      >
                        {t("agent.editor.documents.download")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                variant={uploaded ? "outline" : "default"}
                onClick={() => openDialog(doc.key)}
                disabled={locked}
                className="shrink-0"
              >
                <Upload className="h-3.5 w-3.5 mr-1.5" />
                {uploaded
                  ? t("agent.editor.documents.replace")
                  : t("agent.editor.documents.upload")}
              </Button>
            </div>
          );
        })}
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("agent.editor.documents.uploadTitle", { name: targetName })}
            </DialogTitle>
          </DialogHeader>
          <input
            ref={inputRef}
            type="file"
            accept={acceptAttr("document")}
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploadMutation.isPending}
            className="border-2 border-dashed border-muted-foreground/30 rounded-lg p-10 flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary hover:bg-primary/5 transition-colors disabled:pointer-events-none"
          >
            <Upload className="h-7 w-7" />
            {file ? (
              <span className="text-sm font-medium text-foreground break-all">
                {t("agent.editor.documents.selectedFile", {
                  name: file.name,
                  size: formatFileSize(file.size, i18n.language),
                })}
              </span>
            ) : (
              <span className="text-sm font-medium">{t("agent.editor.documents.chooseFile")}</span>
            )}
            <span className="text-xs">
              {t("agent.editor.documents.fileTypes", {
                types: allowedTypesLabel("document"),
                size: maxUploadMb("document"),
              })}
            </span>
          </button>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={uploadMutation.isPending}>
              {t("common.cancel")}
            </Button>
            <Button onClick={confirmUpload} disabled={!file || uploadMutation.isPending}>
              {uploadMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {t("agent.editor.documents.confirmUpload")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The red "missing" badge of a document row (editor and manager review). */
export function DocumentMissingBadge({ label }: { label: string }) {
  return (
    <Badge
      variant="outline"
      className="text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 gap-1"
    >
      <XCircle className="h-3 w-3" /> {label}
    </Badge>
  );
}
