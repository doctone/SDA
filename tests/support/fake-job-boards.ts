import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";

export const jobBoardSystem = z.enum(["greenhouse", "ashby", "lever"]);

export type JobBoardSystemName = z.infer<typeof jobBoardSystem>;

const boardBody = z.object({ system: jobBoardSystem, board: z.string(), body: z.string(), status: z.number().int() });

export const boardRequests = z.array(z.object({ system: jobBoardSystem, board: z.string(), userAgent: z.string(), wasBusy: z.boolean() }));

export const EMPTY_BOARDS: Record<JobBoardSystemName, string> = {
  greenhouse: '{"jobs":[],"meta":{"total":0}}',
  ashby: '{"jobs":[],"apiVersion":"1"}',
  lever: "[]",
};

function readBoardRequest({ pathname, searchParams }: URL): { system: JobBoardSystemName; board: string } | null {
  const [, name, board] = /^\/(greenhouse|ashby|lever)\/([^/]+?)(?:\/jobs)?$/.exec(pathname) ?? [];
  const system = jobBoardSystem.safeParse(name).data;
  if (system === undefined) {
    return null;
  }
  const expected = {
    greenhouse: pathname.endsWith("/jobs") && searchParams.get("content") === "true",
    ashby: true,
    lever: searchParams.get("mode") === "json",
  };
  return expected[system] ? { system, board: decodeURIComponent(board) } : null;
}

export async function startFakeJobBoards(): Promise<{ url: string; close: () => Promise<void> }> {
  const boards = new Map<string, z.infer<typeof boardBody>>();
  let requests: z.infer<typeof boardRequests> = [];
  const open = { greenhouse: 0, ashby: 0, lever: 0 };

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
      boards.set(`${published.data.system} ${published.data.board}`, published.data);
      return send(200, "null");
    }
    const requested = readBoardRequest(url);
    if (requested === null) {
      return send(400, '{"error":"unexpected request"}');
    }
    const { system, board } = requested;
    requests.push({ system, board, userAgent: request.headers["user-agent"] ?? "", wasBusy: open[system] > 0 });
    open[system] += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    open[system] -= 1;
    const published = boards.get(`${system} ${board}`);
    send(published?.status ?? 200, published?.body ?? EMPTY_BOARDS[system]);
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
