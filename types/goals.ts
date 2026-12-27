export type GoalArea = "work" | "life";
export type GoalStatus = "active" | "completed" | "ended";

interface EvidenceBase {
  id: string;
  checkpointId: string;
  createdAt: string;
}

export interface NoteEvidence extends EvidenceBase {
  kind: "note";
  note: string;
}

export interface LinkEvidence extends EvidenceBase {
  kind: "link";
  url: string;
  note: string | null;
}

export interface FileEvidence extends EvidenceBase {
  kind: "file";
  filePath: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  note: string | null;
}

export type Evidence = NoteEvidence | LinkEvidence | FileEvidence;

interface CheckpointBase {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
}

export interface EvidenceCheckpoint extends CheckpointBase {
  kind: "evidence";
  requiredCount: number;
  completedAt: string | null;
  evidence: Evidence[]; // Newest first
}

export interface FocusHoursCheckpoint extends CheckpointBase {
  kind: "focus_hours";
  requiredMinutes: number;
  minutes: number;
  target: { id: string; label: string; icon: string; color: string };
}

export type Checkpoint = EvidenceCheckpoint | FocusHoursCheckpoint;

export interface Goal {
  id: string;
  userId: string;
  area: GoalArea;
  title: string;
  reason: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, the last day
  status: GoalStatus;
  closedOn: string | null;
  checkpoints: Checkpoint[];
}

/** A short-lived link to a file, or null when the file is missing. */
export type EvidenceUrls = Record<string, string | null>;
