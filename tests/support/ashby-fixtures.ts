type Place = { location: string; region?: string; country?: string };

export type AshbyFixtureJob = Place & { id: string; title: string; text: string; department?: string; elsewhere?: Place[] };

const placeOf = ({ location, region, country }: Place) => ({
  location,
  address: country === undefined ? null : { postalAddress: { addressLocality: location, addressRegion: region, addressCountry: country } },
});

export function ashbyBoard(board: string, jobs: AshbyFixtureJob[]): string {
  const listed = jobs.map(({ id, title, text, department = "Engineering", elsewhere = [], ...place }) => ({
    id,
    title,
    department,
    team: department,
    ...placeOf(place),
    secondaryLocations: elsewhere.map(placeOf),
    publishedAt: "2020-01-02T09:00:00.000+00:00",
    jobUrl: `https://jobs.ashbyhq.com/${board}/${id}`,
    descriptionHtml: `<h2>About us</h2><ul><li>${text}</li></ul>`,
    descriptionPlain: `About us\n${text}`,
  }));
  return JSON.stringify({ jobs: listed, apiVersion: "1" });
}
