"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ExternalLink, FileText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteEvidence, getEvidenceUrls } from "@/app/actions/goal-actions";
import { Button } from "@/components/ui/button";
import { formatDate, toLocalDateString } from "@/lib/local-date";
import type {
  Evidence,
  EvidenceCheckpoint,
  EvidenceUrls,
  FileEvidence,
} from "@/types/goals";
import { ConfirmDialog } from "./confirm-dialog";

const LOAD_ERROR = "Couldn't load this file. Please try again.";

interface EvidenceListProps {
  checkpoint: EvidenceCheckpoint;
  isActive: boolean;
  today: string | null;
}

export function EvidenceList({ checkpoint, isActive, today }: EvidenceListProps) {
  const { evidence } = checkpoint;
  const [urls, setUrls] = useState<EvidenceUrls>({});
  const [deleting, setDeleting] = useState<Evidence | null>(null);

  const loadUrls = useCallback(async (ids: string[]): Promise<EvidenceUrls | null> => {
    try {
      const result = await getEvidenceUrls(ids);
      if (!result.success || !result.data) return null;
      setUrls((current) => ({ ...current, ...result.data }));
      return result.data;
    } catch (err) {
      console.error("Error loading evidence files:", err);
      return null;
    }
  }, []);

  const fileIds = evidence
    .filter((item) => item.kind === "file")
    .map((item) => item.id)
    .join(",");
  useEffect(() => {
    if (fileIds) loadUrls(fileIds.split(","));
  }, [fileIds, loadUrls]);

  if (evidence.length === 0) {
    return <p className="text-sm text-muted-foreground">No evidence yet</p>;
  }

  const willReopen =
    checkpoint.completedAt !== null && evidence.length - 1 < checkpoint.requiredCount;

  return (
    <>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {evidence.map((item) => (
          <li key={item.id} className="flex items-start gap-3 p-4">
            <div className="min-w-0 flex-1 space-y-2">
              {item.kind === "link" && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-foreground underline underline-offset-4"
                >
                  <span className="truncate">{item.url}</span>
                  <ExternalLink className="w-4 h-4 shrink-0" aria-label="Opens in a new tab" />
                </a>
              )}
              {item.kind === "file" && (
                <EvidenceFile item={item} url={urls[item.id]} loadUrls={loadUrls} />
              )}
              {item.note && (
                <p className="whitespace-pre-line break-words text-sm text-foreground">
                  {item.note}
                </p>
              )}
              <p className="h-4 text-xs text-muted-foreground">
                {/* The user's time zone is only known in the browser, like today's date */}
                {today && `Added ${formatDate(toLocalDateString(new Date(item.createdAt)))}`}
              </p>
            </div>
            {isActive && (
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground"
                aria-label="Delete evidence"
                onClick={() => setDeleting(item)}
              >
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Delete this evidence?"
        description={
          willReopen
            ? "This can't be undone. The checkpoint will no longer be complete, because too little evidence will be left."
            : "This can't be undone."
        }
        confirmLabel="Delete evidence"
        destructive
        onConfirm={() => deleteEvidence(deleting!.id)}
      />
    </>
  );
}

function EvidenceFile({
  item,
  url,
  loadUrls,
}: {
  item: FileEvidence;
  /** Undefined while loading, null when the file is missing */
  url: string | null | undefined;
  loadUrls: (ids: string[]) => Promise<EvidenceUrls | null>;
}) {
  const hasRetried = useRef(false);
  const isImage = item.fileType.startsWith("image/");

  // Links expire after 5 minutes, so ask for a new one each time
  async function open() {
    // Opened before waiting, or the browser would block it as a pop-up
    const tab = window.open("", "_blank");
    const fresh = await loadUrls([item.id]);
    const freshUrl = fresh?.[item.id];

    if (!freshUrl) {
      tab?.close();
      if (!fresh) toast.error(LOAD_ERROR);
      return;
    }
    if (!tab) {
      toast.error("Your browser blocked the new tab. Allow pop-ups to open files.");
      return;
    }
    tab.opener = null;
    tab.location.href = freshUrl;
  }

  function handleImageError() {
    // Most likely expired. Try one new link, but don't loop on a broken image.
    if (hasRetried.current) return;
    hasRetried.current = true;
    loadUrls([item.id]);
  }

  if (url === null) {
    return (
      <p className="break-words text-sm text-muted-foreground">
        File unavailable: {item.fileName}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {isImage && (
        <button
          type="button"
          onClick={open}
          aria-label={`Open ${item.fileName}`}
          className="relative block h-48 w-full overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {url && (
            <Image
              src={url}
              alt={item.note || item.fileName}
              fill
              // Keeps private images out of the image optimizer's cache
              unoptimized
              className="object-contain"
              onError={handleImageError}
              onLoad={() => {
                hasRetried.current = false;
              }}
            />
          )}
        </button>
      )}
      <p className="break-words text-sm font-medium text-foreground">{item.fileName}</p>
      {!isImage && (
        <Button variant="outline" size="sm" onClick={open}>
          <FileText />
          Open PDF
        </Button>
      )}
    </div>
  );
}
