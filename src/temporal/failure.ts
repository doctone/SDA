import { ActivityFailure } from "@temporalio/workflow";

export function describeFailure(error: unknown): string {
  if (error instanceof ActivityFailure && error.cause) {
    return error.cause.message;
  }
  return error instanceof Error ? error.message : String(error);
}
