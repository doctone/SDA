import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";

const boardBody = z.object({ board: z.string(), body: z.string(), status: z.number().int() });

export const boardRequests = z.array(z.object({ board: z.string(), userAgent: z.string(), wasBusy: z.boolean() }));

export const EMPTY_BOARD = '{"jobs":[],"meta":{"total":0}}';

type FakeSystem = { emptyBoard: string; findBoard: (url: URL) => string | undefined };

export const FAKE_SYSTEMS = {
  greenhouse: {
    emptyBoard: EMPTY_BOARD,
    findBoard: ({ pathname, searchParams }) => (searchParams.get("content") === "true" ? /^\/v1\/boards\/([^/]+)\/jobs$/.exec(pathname)?.[1] : undefined),
  },
  ashby: {
    emptyBoard: '{"jobs":[],"apiVersion":"1"}',
    findBoard: ({ pathname }) => /^\/posting-api\/job-board\/([^/]+)$/.exec(pathname)?.[1],
  },
  lever: {
    emptyBoard: "[]",
    findBoard: ({ pathname, searchParams }) => (searchParams.get("mode") === "json" ? /^\/v0\/postings\/([^/]+)$/.exec(pathname)?.[1] : undefined),
  },
} satisfies Record<string, FakeSystem>;

export async function startFakeJobBoards({ emptyBoard, findBoard }: FakeSystem): Promise<{ url: string; close: () => Promise<void> }> {
  const boards = new Map<string, z.infer<typeof boardBody>>();
  let requests: z.infer<typeof boardRequests> = [];
  let open = 0;

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const send = (status: number, body: string) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(body);
    };
    if (url.pathname === "/__reset") {
      boards.clear();
      requests = [];
      return send(200, "null");
    }
    if (url.pathname === "/__requests") {
      return send(200, JSON.stringify(requests));
    }
    if (url.pathname === "/__boards") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.from(chunk));
      }
      const published = boardBody.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      if (!published.success) {
        return send(400, JSON.stringify({ error: published.error.message }));
      }
      boards.set(published.data.board, published.data);
      return send(200, "null");
    }
    const board = findBoard(url);
    if (board === undefined) {
      return send(400, '{"error":"unexpected request"}');
    }
    requests.push({ board, userAgent: request.headers["user-agent"] ?? "", wasBusy: open > 0 });
    open += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    open -= 1;
    const published = boards.get(board);
    send(published?.status ?? 200, published?.body ?? emptyBoard);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
