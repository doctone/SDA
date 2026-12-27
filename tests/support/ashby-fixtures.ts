import type { FixtureJob } from "./greenhouse-fixtures";

export function ashbyBoard(board: string, jobs: FixtureJob[]): string {
  const listed = jobs.map(({ id, title, location, country, otherLocations = [], text, department, published }) => ({
    id: `ashby-${id}`,
    title,
    department: department ?? null,
    team: null,
    location,
    secondaryLocations: otherLocations.map((name) => ({ location: name, address: null })),
    address: country === undefined ? null : { postalAddress: { addressCountry: country } },
    publishedAt: published ?? null,
    isListed: true,
    jobUrl: `https://jobs.ashbyhq.com/${board}/ashby-${id}`,
    descriptionHtml: `<p>About us</p><ul><li><p>${text}</p></li></ul>`,
    descriptionPlain: `About us\n\n- ${text}`,
  }));
  return JSON.stringify({ jobs: listed, apiVersion: "1" });
}
