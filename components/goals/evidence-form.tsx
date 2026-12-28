"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { addEvidence, getGoal } from "@/app/actions/goal-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCEPTED_FILE_TYPES,
  EVIDENCE_BUCKET,
  evidenceFileError,
  evidenceFilePath,
} from "@/lib/evidence-file";
import { evidenceSchema, MAX_NOTE, type EvidenceInput } from "@/lib/goal-schema";
import { createClientSupabase } from "@/lib/supabase-client";
import type { Goal } from "@/types/goals";
import { ChoiceGroup } from "./choice-group";

const UNCONFIRMED =
  "Couldn't confirm that this was saved. Reload the page and check before adding it again.";

interface EvidenceFormProps {
  goal: Goal;
  checkpointId: string;
  onClose: () => void;
}

export function EvidenceForm({ goal, checkpointId, onClose }: EvidenceFormProps) {
  const id = useId();
  const router = useRouter();
  const [kind, setKind] = useState<EvidenceInput["kind"]>("file");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function saveText(input: EvidenceInput): Promise<string | null> {
    const parsed = evidenceSchema.safeParse(input);
    if (!parsed.success) return parsed.error.issues[0].message;

    try {
      const result = await addEvidence(checkpointId, parsed.data);
      return result.success ? null : (result.error ?? "Something went wrong.");
    } catch (err) {
      console.error("Error adding evidence:", err);
      router.refresh();
      return UNCONFIRMED;
    }
  }

  // Files go straight to storage, because server actions only accept 1 MB
  async function saveFile(chosen: File | null): Promise<string | null> {
    if (!chosen) return "Choose a file.";
    const invalid = evidenceFileError(chosen);
    if (invalid) return invalid;

    const bucket = createClientSupabase().storage.from(EVIDENCE_BUCKET);
    const path = evidenceFilePath(goal.userId, goal.id, chosen.type);

    async function removeUpload() {
      const { error: removeError } = await bucket.remove([path]);
      if (removeError) console.error("Error removing unused upload:", removeError);
    }

    const { error: uploadError } = await bucket.upload(path, chosen, {
      upsert: false,
      contentType: chosen.type,
    });
    if (uploadError) {
      console.error("Error uploading evidence:", uploadError);
      // The file may have arrived even though the reply did not
      await removeUpload();
      return "The file couldn't be uploaded. Check your connection and try again.";
    }

    try {
      const result = await addEvidence(checkpointId, {
        kind: "file",
        note,
        filePath: path,
        fileName: chosen.name.slice(-255),
      });
      if (result.success) return null;

      await removeUpload();
      return result.error ?? "Something went wrong.";
    } catch (err) {
      console.error("Error adding evidence:", err);
    }

    // The record may have been saved, so look before removing its file
    const saved = await isFileSaved(path);
    if (saved === null) return UNCONFIRMED;
    if (saved) {
      router.refresh();
      return null;
    }
    await removeUpload();
    return "The file couldn't be saved. Please try again.";
  }

  /** Whether a record points to this file, or null when that can't be checked. */
  async function isFileSaved(path: string): Promise<boolean | null> {
    try {
      const result = await getGoal(goal.id);
      if (!result.success || !result.data) return null;
      return result.data.checkpoints.some(
        (c) =>
          c.kind === "evidence" &&
          c.evidence.some((e) => e.kind === "file" && e.filePath === path)
      );
    } catch {
      return null;
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      const failure =
        kind === "file"
          ? await saveFile(file)
          : await saveText(kind === "link" ? { kind, url, note } : { kind, note });
      setError(failure);
      if (!failure) onClose();
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 rounded-xl border border-border p-4"
    >
      <ChoiceGroup
        legend="Add evidence"
        options={[
          { value: "file", label: "File" },
          { value: "link", label: "Link" },
          { value: "note", label: "Note" },
        ]}
        value={kind}
        onChange={(next) => {
          setKind(next);
          setError(null);
        }}
      />

      {kind === "file" && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-file`}>Image or PDF, up to 10 MB</Label>
          <Input
            id={`${id}-file`}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            disabled={isSaving}
            onChange={(e) => {
              const chosen = e.target.files?.[0] ?? null;
              setFile(chosen);
              setError(chosen && evidenceFileError(chosen));
            }}
          />
        </div>
      )}

      {kind === "link" && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-url`}>Link</Label>
          <Input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor={`${id}-note`}>
          {kind === "note" ? "What did you do?" : "Caption (optional)"}
        </Label>
        <Textarea
          id={`${id}-note`}
          value={note}
          maxLength={MAX_NOTE}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? (kind === "file" ? "Uploading..." : "Saving...") : "Save evidence"}
        </Button>
        <Button type="button" variant="ghost" disabled={isSaving} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
