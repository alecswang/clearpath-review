import { addBusinessDays } from "@/lib/dates";

/** How long reviews may take. The compliance lead sets these. */
export interface ReviewTimes {
  /** Business days for a normal review. */
  reviewDays: number;
  /** Business days for an ad that lost its approval. It may still be running, so it can't wait as long. */
  reopenedDays: number;
  /** A reviewer always gets this many hours, however soon the launch is. */
  shortestHours: number;
}
export const STARTING_TIMES: ReviewTimes = { reviewDays: 3, reopenedDays: 1, shortestHours: 4 };

/** The morning before launch, Pacific time. */
const beforeLaunch = (launchDate: string) => new Date(Date.parse(`${launchDate}T00:00:00Z`) - 8 * 60 * 60 * 1000);

/** A normal review, or the morning before launch if that's sooner. */
export function dueDate(submittedAt: Date, launchDate: string | null, times: ReviewTimes): Date {
  const standard = addBusinessDays(submittedAt, times.reviewDays);
  if (!launchDate) return standard;
  const soonest = submittedAt.getTime() + times.shortestHours * 60 * 60 * 1000;
  return new Date(Math.max(soonest, Math.min(standard.getTime(), beforeLaunch(launchDate).getTime())));
}

/** True when the launch comes too soon for a normal review. */
export const isRush = (launchDate: string, reviewDays: number, now = new Date()) =>
  beforeLaunch(launchDate) < addBusinessDays(now, reviewDays);
