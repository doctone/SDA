export type LeverFixtureJob = {
  id: string;
  title: string;
  location: string;
  country?: string;
  allLocations?: string[];
  opening?: string;
  requirement: string;
  team?: string;
  created?: number;
};

export function leverBoard(board: string, jobs: LeverFixtureJob[]): string {
  return JSON.stringify(
    jobs.map(({ id, title, location, country, allLocations, opening = "About us", requirement, team, created }) => ({
      additional: "<div>We are an equal opportunity employer</div>",
      categories: { commitment: "Permanent", location, team, allLocations: allLocations ?? [location] },
      createdAt: created ?? Date.UTC(2026, 10, 2, 9),
      description: `<div>${opening}</div>`,
      id,
      lists: [{ text: "What we need", content: `<li>${requirement}</li>` }],
      text: title,
      country: country ?? null,
      hostedUrl: `https://jobs.lever.co/${board}/${id}`,
    })),
  );
}
