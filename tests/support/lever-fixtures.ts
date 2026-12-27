import type { FixtureJob } from "./greenhouse-fixtures";

export function leverBoard(board: string, jobs: FixtureJob[]): string {
  return JSON.stringify(
    jobs.map(({ id, title, location, country, otherLocations = [], text, department, published }) => ({
      additional: "<div>We are an equal opportunity employer</div>",
      categories: { location, team: department, allLocations: [location, ...otherLocations] },
      createdAt: published === undefined ? null : new Date(published).getTime(),
      description: "<div>About us</div>",
      id: `lever-${id}`,
      lists: [{ text: "What you bring", content: `<li>${text}</li>` }],
      text: title,
      country: country ?? null,
      hostedUrl: `https://jobs.lever.co/${board}/lever-${id}`,
    })),
  );
}
