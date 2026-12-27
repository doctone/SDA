export type FixtureJob = { id: number; title: string; location: string; text: string; department?: string; offices?: string[]; published?: string };

export function greenhouseBoard(board: string, jobs: FixtureJob[]): string {
  const listed = jobs.map(({ id, title, location, text, department, offices = [], published }) => ({
    absolute_url: `https://job-boards.greenhouse.io/${board}/jobs/${id}`,
    id,
    title,
    first_published: published ?? null,
    location: { name: location },
    content: `&lt;div&gt;&lt;p&gt;About us&lt;/p&gt;&lt;ul&gt;&lt;li&gt;${text}&lt;/li&gt;&lt;/ul&gt;&lt;/div&gt;`,
    departments: department === undefined ? [] : [{ id: 1, name: department }],
    offices: offices.map((name, index) => ({ id: index, name, location: null })),
  }));
  return JSON.stringify({ jobs: listed, meta: { total: listed.length } });
}

export type ListedJob = { id: string; title: string; location: string; country?: string; otherLocations?: string[]; text: string; department?: string; published?: string };

export function ashbyBoard(board: string, jobs: ListedJob[]): string {
  const addressIn = (country?: string) => ({ postalAddress: country === undefined ? {} : { addressCountry: country } });
  const listed = jobs.map(({ id, title, location, country, otherLocations = [], text, department = "Engineering", published = "2026-01-02T09:00:00.000+00:00" }) => ({
    id,
    title,
    department,
    team: department,
    location,
    secondaryLocations: otherLocations.map((name) => ({ location: name, address: addressIn() })),
    publishedAt: published,
    isListed: true,
    address: addressIn(country),
    jobUrl: `https://jobs.ashbyhq.com/${board}/${id}`,
    descriptionHtml: `<h2>About us</h2><ul><li><p>${text}</p></li></ul>`,
    descriptionPlain: `About us\n\n- ${text}`,
  }));
  return JSON.stringify({ jobs: listed, apiVersion: "1" });
}

export function leverBoard(board: string, jobs: ListedJob[]): string {
  return JSON.stringify(
    jobs.map(({ id, title, location, country, otherLocations = [], text, department = "Engineering", published = "2026-01-02T09:00:00.000Z" }) => ({
      id,
      text: title,
      categories: { location, team: department, allLocations: [location, ...otherLocations] },
      country: country ?? null,
      createdAt: Date.parse(published),
      description: "<div>About us</div>",
      descriptionPlain: "About us",
      lists: [{ text: "What you need", content: `<li>${text}</li>` }],
      additional: "<div>Apply today</div>",
      hostedUrl: `https://jobs.lever.co/${board}/${id}`,
    })),
  );
}
