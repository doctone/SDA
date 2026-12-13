import type { RunStatus } from "@/lib/thread-data";

const STYLES: Record<RunStatus, { label: string; className: string }> = {
  running: { label: "Running", className: "bg-accent/15 text-orange-300 ring-accent/40" },
  completed: { label: "Completed", className: "bg-green-500/10 text-green-300 ring-green-500/30" },
  failed: { label: "Failed", className: "bg-red-500/10 text-red-300 ring-red-500/30" },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const style = STYLES[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style.className}`}>
      {style.label}
    </span>
  );
}
