import "server-only";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import { affiliates, users } from "@/db/schema";
import { UserError } from "./errors";
import type { Role } from "./types";

const COOKIE = "clearpath_user";

function secret(): Uint8Array {
  const value = process.env.SESSION_SECRET;
  if (!value && process.env.VERCEL) throw new Error("SESSION_SECRET is not set.");
  return new TextEncoder().encode(value ?? "local-development-only");
}

export interface CurrentUser {
  id: string;
  name: string;
  title: string;
  role: Role;
  affiliateId: string | null;
  affiliateName: string | null;
}

/** Demo sign-in. It proves which sample person was picked, not who the visitor is. */
export async function signInAs(userId: string): Promise<void> {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setExpirationTime("30d").sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !!process.env.VERCEL,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let userId: string | undefined;
  try {
    userId = (await jwtVerify(token, secret(), { algorithms: ["HS256"] })).payload.sub;
  } catch {
    return null;
  }
  if (!userId) return null;
  const [row] = await db
    .select({ user: users, affiliateName: affiliates.name })
    .from(users)
    .leftJoin(affiliates, eq(affiliates.id, users.affiliateId))
    .where(eq(users.id, userId));
  return row ? { ...row.user, affiliateName: row.affiliateName } : null;
});

export const isReviewer = (user: { role: Role }) => user.role === "reviewer" || user.role === "lead";
export const isSubmitter = (user: { role: Role }) => user.role === "marketer" || user.role === "affiliate";
const HOME: Record<Role, string> = { marketer: "/submit", affiliate: "/submit", reviewer: "/queue", lead: "/dashboard" };
/** The page each role starts on, and where the logo goes. */
export const homePath = (user: { role: Role }) => HOME[user.role];

/** For pages. Sends visitors who can't see the page somewhere useful. */
export async function requirePageUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (roles && !roles.includes(user.role)) redirect(homePath(user));
  return user;
}

/** For server actions. Every write calls this first. */
export async function requireActor(roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new UserError("Choose a demo role first.");
  if (!roles.includes(user.role)) throw new UserError("Your role can't do this.");
  return user;
}
