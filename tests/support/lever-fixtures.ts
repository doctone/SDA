export type LeverFixtureJob = { id: string; title: string; text: string; locations: string[]; country?: string; department?: string };

export function leverBoard(board: string, jobs: LeverFixtureJob[]): string {
  return JSON.stringify(
    jobs.map(({ id, title, text, locations, country = null, department = "Engineering" }) => ({
      id,
      text: title,
      createdAt: Date.UTC(2020, 0, 2, 9),
      country,
      categories: { department, location: locations[0], allLocations: locations },
      description: "<div>About us</div>",
      lists: [{ text: "What you bring", content: `<li>${text}</li>` }],
      additional: "<p>Benefits &amp; perks</p>",
      hostedUrl: `https://jobs.lever.co/${board}/${id}`,
    })),
  );
}
