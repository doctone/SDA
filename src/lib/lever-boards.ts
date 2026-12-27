import type { JobBoardCompany } from "./job-boards";

export const LEVER_BOARDS: (JobBoardCompany & { isInEu?: boolean })[] = [
  { name: "Board Intelligence", board: "boardintelligence", addedOn: "2026-12-27" },
  { name: "Careology", board: "careology", addedOn: "2026-12-27" },
  { name: "Farfetch", board: "farfetch", addedOn: "2026-12-27" },
  { name: "Frontier", board: "frontier", addedOn: "2026-12-27", isInEu: true },
  { name: "GPDQ", board: "gpdq", addedOn: "2026-12-27" },
  { name: "Kwalee", board: "kwalee", addedOn: "2026-12-27", isInEu: true },
  { name: "Matillion", board: "matillion", addedOn: "2026-12-27" },
  { name: "Moonpig", board: "moonpig", addedOn: "2026-12-27" },
  { name: "Mulberry", board: "mulberry", addedOn: "2026-12-27" },
  { name: "Numan", board: "numan", addedOn: "2026-12-27", isInEu: true },
  { name: "Octopus Energy", board: "octoenergy", addedOn: "2026-12-27" },
  { name: "Opencast", board: "opencast", addedOn: "2026-12-27", isInEu: true },
  { name: "Peppy", board: "peppy", addedOn: "2026-12-27", isInEu: true },
  { name: "Recognise Bank", board: "recognisebank", addedOn: "2026-12-27" },
  { name: "Scott Logic", board: "scottlogic", addedOn: "2026-12-27" },
  { name: "Thirdfort", board: "thirdfort", addedOn: "2026-12-27", isInEu: true },
  { name: "Vidsy", board: "vidsy", addedOn: "2026-12-27" },
  { name: "Zopa", board: "zopa", addedOn: "2026-12-27" },
];
