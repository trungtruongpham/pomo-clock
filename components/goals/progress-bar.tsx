import { toPercent } from "@/lib/goal-progress";
import { cn } from "@/lib/utils";

/** `value` runs from 0 to 1. */
export function ProgressBar({
  value,
  label,
  className = "from-rose-500 to-red-500",
}: {
  value: number;
  label: string;
  className?: string;
}) {
  const percent = toPercent(value);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn("h-full rounded-full bg-gradient-to-r", className)}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
