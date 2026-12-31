/** An error whose message is safe and useful to show. */
export class UserError extends Error {}

/** Someone else changed this first. The page refreshes itself, so the person sees the latest. */
export class StaleError extends UserError {
  constructor(
    message: string,
    /** The ad isn't under review anymore, so the review tools are gone from the latest page. */ readonly closed = false,
  ) {
    super(message);
  }
}
