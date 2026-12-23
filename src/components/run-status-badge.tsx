import type { RunStatus } from "@/lib/thread-data";

const STYLES: Record<RunStatus, { label: string; className: string }> = {
  running: { label: "Running", className: "border-gold bg-gold/15 text-gold" },
  completed: { label: "Completed", className: "border-success/60 bg-success/10 text-success" },
  failed: { label: "Failed", className: "border-danger/60 bg-danger/10 text-danger" },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const style = STYLES[status];
  return (
    <span className={`badge ${style.className}`}>
      {style.label}
    </span>
  );
}
