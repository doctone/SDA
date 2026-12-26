import { parseArgs } from "node:util";
import { z } from "zod";
import { getSql } from "../src/lib/db";
import { removeAuthor, removePost } from "../src/lib/raw-responses";

const optionsSchema = z.union([
  z.strictObject({ post: z.coerce.number().int().positive() }),
  z.strictObject({ author: z.string().regex(/^[A-Za-z0-9_-]+$/) }),
]);

async function removePosts(): Promise<void> {
  const { values } = parseArgs({ options: { post: { type: "string" }, author: { type: "string" } } });
  const options = optionsSchema.safeParse({ ...values });
  if (!options.success) {
    throw new Error("Pass either --post <HN item ID> or --author <HN username>");
  }
  try {
    if ("post" in options.data) {
      await removePost(options.data.post);
      console.log(`Removed post ${options.data.post}. It will not be collected again.`);
    } else {
      const count = await removeAuthor(options.data.author);
      console.log(`Removed ${count} posts from ${options.data.author}. Their posts will not be collected again.`);
    }
  } finally {
    await getSql().end();
  }
}

removePosts().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
