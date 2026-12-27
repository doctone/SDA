import { ApplicationFailure, heartbeat, log } from "@temporalio/activity";
import { findSource } from "../sources";
import { PermanentSourceError, type Source, type SourceContext } from "../sources/source";

const context: SourceContext = {
  heartbeat: () => heartbeat(),
  warn: (message, details) => log.warn(message, details),
};

export async function withSource<T>(name: string, work: (source: Source, context: SourceContext) => Promise<T>): Promise<T> {
  try {
    return await work(findSource(name), context);
  } catch (error) {
    if (error instanceof PermanentSourceError) {
      throw ApplicationFailure.nonRetryable(error.message, error.type);
    }
    throw error;
  }
}
