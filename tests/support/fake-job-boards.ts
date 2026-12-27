import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";

const boardBody = z.object({ board: z.string(), body: z.string(), status: z.number().int() });

export const boardRequests = z.array(z.object({ path: z.string(), board: z.string(), userAgent: z.string(), wasBusy: z.boolean() }));

export const EMPTY_BOARD = '{"jobs":[],"meta":{"total":0}}';

type FakeBoards = { path: RegExp; query: [string, string] | null; emptyBoard: string };

export const FAKE_GREENHOUSE: FakeBoards = { path: /^\/v1\/boards\/([^/]+)\/jobs$/, query: ["content", "true"], emptyBoard: EMPTY_BOARD };
export const FAKE_ASHBY: FakeBoards = { path: /^\/posting-api\/job-board\/([^/]+)$/, query: null, emptyBoard: '{"jobs":[],"apiVersion":"1"}' };
export const FAKE_LEVER: FakeBoards = { path: /^(?:\/eu)?\/v0\/postings\/([^/]+)$/, query: ["mode", "json"], emptyBoard: "[]" };

export async function startFakeJobBoards({ path, query, emptyBoard }: FakeBoards): Promise<{ url: string; close: () => Promise<void> }> {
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
    const board = path.exec(url.pathname)?.[1];
    if (board === undefined || (query !== null && url.searchParams.get(query[0]) !== query[1])) {
      return send(400, '{"error":"unexpected request"}');
    }
    requests.push({ path: url.pathname, board, userAgent: request.headers["user-agent"] ?? "", wasBusy: open > 0 });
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
