import type { JobBoard } from "./job-boards";

export type LeverBoard = JobBoard & { isInEu?: boolean };

export const LEVER_BOARDS: LeverBoard[] = [
  { name: "Kpler", board: "kpler", addedOn: "2026-12-27" },
  { name: "Matillion", board: "matillion", addedOn: "2026-12-27" },
  { name: "Moonpig", board: "moonpig", addedOn: "2026-12-27" },
  { name: "Mulberry", board: "mulberry", addedOn: "2026-12-27" },
  { name: "Numan", board: "numan", addedOn: "2026-12-27", isInEu: true },
  { name: "Opencast", board: "opencast", addedOn: "2026-12-27", isInEu: true },
  { name: "Zopa", board: "zopa", addedOn: "2026-12-27" },
];
