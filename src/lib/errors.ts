/** An error whose message is safe and useful to show. */
export class UserError extends Error {}

/** Someone else changed this first. The page refreshes itself, so the person sees the latest. */
export class StaleError extends UserError {}
