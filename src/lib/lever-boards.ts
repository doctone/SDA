import type { JobBoard } from "./job-boards";

type LeverBoard = JobBoard & { isInEu?: true };

export const LEVER_BOARDS: LeverBoard[] = [
  { name: "Airalo", board: "airalo", addedOn: "2026-12-27" },
  { name: "Board Intelligence", board: "boardintelligence", addedOn: "2026-12-27" },
  { name: "Invinity", board: "invinity", addedOn: "2026-12-27" },
  { name: "Kpler", board: "kpler", addedOn: "2026-12-27" },
  { name: "Malt", board: "malt", addedOn: "2026-12-27" },
  { name: "Matillion", board: "matillion", addedOn: "2026-12-27" },
  { name: "MOO", board: "moo", addedOn: "2026-12-27" },
  { name: "Moonpig", board: "moonpig", addedOn: "2026-12-27" },
  { name: "Mulberry", board: "mulberry", addedOn: "2026-12-27" },
  { name: "Opencast", board: "opencast", addedOn: "2026-12-27", isInEu: true },
  { name: "Scott Logic", board: "scottlogic", addedOn: "2026-12-27" },
  { name: "Thirdfort", board: "thirdfort", addedOn: "2026-12-27", isInEu: true },
  { name: "Zopa", board: "zopa", addedOn: "2026-12-27" },
];
