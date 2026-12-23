"use client";

import { useActionState } from "react";
import { startRun, type StartRunState } from "../../actions";

export function RerunButton({ threadId, label }: { threadId: number; label: string }) {
  const [state, formAction, isPending] = useActionState(startRun, { message: null, input: "" } satisfies StartRunState);
  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="thread" value={threadId} />
      <button
        type="submit"
        disabled={isPending}
        className={`btn ${label === "Analyse thread" ? "btn-primary" : "btn-secondary"}`}
      >
        {isPending ? "Starting…" : label}
      </button>
      {state.message && (
        <p role="alert" className="text-xs text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}
