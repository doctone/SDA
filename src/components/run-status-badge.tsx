import type { RunStatus } from "@/lib/thread-data";

const STYLES: Record<RunStatus, { label: string; className: string }> = {
  running: { label: "Running", className: "border-fg bg-fg text-canvas" },
  completed: { label: "Completed", className: "border-success text-success" },
  failed: { label: "Failed", className: "border-danger text-danger" },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const style = STYLES[status];
  return (
    <span className={`badge ${style.className}`}>
      {style.label}
    </span>
  );
}
