export type FixtureJob = {
  id: number;
  title: string;
  location: string;
  text: string;
  country?: string;
  otherLocations?: string[];
  department?: string;
  offices?: string[];
  published?: string;
};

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
