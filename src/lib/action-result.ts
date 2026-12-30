import "server-only";
import { unstable_rethrow } from "next/navigation";
import { UserError } from "./errors";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Runs a server action and turns failures into messages. Unexpected errors are logged, not shown. */
export async function runAction<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong and nothing was saved. Try again." };
  }
}
