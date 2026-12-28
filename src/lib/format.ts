const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const fullMonthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

/** "2026-11" becomes "Nov 2026". */
export function formatMonth(month: string): string {
  return monthYear.format(new Date(`${month}-01T00:00:00Z`));
}

export function formatFullMonth(month: string): string {
  return fullMonthYear.format(new Date(`${month}-01T00:00:00Z`));
}

export function formatShownMonth({ month, isUnfinished }: { month: string; isUnfinished: boolean }, format = formatMonth): string {
  return isUnfinished ? `${format(month)} (unfinished)` : format(month);
}

export function formatPosts(count: number): string {
  return `${count} ${count === 1 ? "post" : "posts"}`;
}

export function formatDay(date: Date): string {
  return day.format(date);
}

export function formatShare(share: number | null): string {
  return share === null ? "–" : `${Math.round(share * 100)}%`;
}
