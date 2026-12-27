export type AshbyFixtureJob = {
  id: string;
  title: string;
  location: string;
  country?: string;
  elsewhere?: { location: string; country?: string }[];
  text: string;
  department?: string;
  published?: string;
};

const addressIn = (country?: string) => (country === undefined ? null : { addressCountry: country });

export function ashbyBoard(board: string, jobs: AshbyFixtureJob[]): string {
  const listed = jobs.map(({ id, title, location, country, elsewhere = [], text, department, published }) => ({
    id,
    title,
    department: department ?? null,
    team: null,
    location,
    secondaryLocations: elsewhere.map((place) => ({ location: place.location, address: addressIn(place.country) })),
    publishedAt: published ?? "2026-11-02T09:00:00.000+00:00",
    isListed: true,
    address: { postalAddress: addressIn(country) },
    jobUrl: `https://jobs.ashbyhq.com/${board}/${id}`,
    descriptionHtml: `<h1>About us</h1><ul><li><p style="min-height:1.5em">${text}</p></li></ul>`,
    descriptionPlain: text,
  }));
  return JSON.stringify({ jobs: listed, apiVersion: "1" });
}
