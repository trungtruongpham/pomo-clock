"use client";

import { useId, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { MAX_REASON, MAX_TITLE } from "@/lib/goal-schema";
import type { ActionResponse } from "@/types/actions";

interface EditTextDialogProps {
  heading: string;
  title: string;
  /** Leave out for text that has no reason, such as a checkpoint. */
  reason?: string;
  onSave: (values: { title: string; reason: string }) => Promise<ActionResponse>;
}

/** A pencil button that opens a form for editing a title, and optionally a reason. */
export function EditTextDialog({ heading, title, reason, onSave }: EditTextDialogProps) {
  const id = useId();
  const { isPending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState({ title, reason: reason ?? "" });

  function handleOpenChange(next: boolean) {
    if (next) {
      setValues({ title, reason: reason ?? "" });
      setError(null);
    }
    setOpen(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const failure = await run(() => onSave(values));
    setError(failure);
    if (!failure) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          aria-label={`${heading}: ${title}`}
        >
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{heading}</DialogTitle>
            <DialogDescription>
              Amounts, targets and due dates can&apos;t be changed.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-title`}>Title</Label>
            <Input
              id={`${id}-title`}
              value={values.title}
              maxLength={MAX_TITLE}
              required
              onChange={(e) => setValues({ ...values, title: e.target.value })}
            />
          </div>
          {reason !== undefined && (
            <div className="grid gap-2">
              <Label htmlFor={`${id}-reason`}>Why does this matter? (optional)</Label>
              <Textarea
                id={`${id}-reason`}
                value={values.reason}
                maxLength={MAX_REASON}
                onChange={(e) => setValues({ ...values, reason: e.target.value })}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
