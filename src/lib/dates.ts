const DAY = 24 * 60 * 60 * 1000;
/** ClearPath works on Pacific time, so due dates and "today" don't shift with the server. */
const ZONE = "America/Los_Angeles";

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

/** A calendar date such as "2026-12-31". */
export const toDateString = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(date);

export const today = () => toDateString(new Date());

export function daysUntil(dateString: string, from = today()): number {
  return Math.round((Date.parse(`${dateString}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

export function addBusinessDays(date: Date, days: number): Date {
  let result = date;
  for (let left = days; left > 0;) {
    result = addDays(result, 1);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, weekday: "short" }).format(result);
    if (weekday !== "Sat" && weekday !== "Sun") left -= 1;
  }
  return result;
}

export const formatDate = (value: Date | string) =>
  typeof value === "string"
    ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(
        new Date(`${value}T00:00:00Z`),
      )
    : new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "short", day: "numeric", year: "numeric" }).format(
        value,
      );

export const formatDateTime = (value: Date) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(value);

/** "2 days overdue", "due in 5 hours", "due tomorrow" */
export function describeDue(due: Date, now = new Date()): string {
  const hours = (due.getTime() - now.getTime()) / 3_600_000;
  const amount = (h: number) => {
    const abs = Math.abs(h);
    if (abs < 1) return "under an hour";
    if (abs < 24) return `${Math.round(abs)} hour${Math.round(abs) === 1 ? "" : "s"}`;
    const days = Math.round(abs / 24);
    return `${days} day${days === 1 ? "" : "s"}`;
  };
  return hours < 0 ? `${amount(hours)} overdue` : `Due in ${amount(hours)}`;
}

export function describeAge(date: Date, now = new Date()): string {
  const minutes = Math.max(0, (now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  const days = Math.floor(minutes / 1440);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
