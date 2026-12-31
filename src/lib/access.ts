import type { CurrentUser } from "./session";

/** Reviewers see everything. Marketers see their own assets. Affiliates see assets from their own company. */
export function canView(
  user: Pick<CurrentUser, "id" | "role" | "affiliateId">,
  asset: { submitterId: string; affiliateId: string | null },
): boolean {
  if (user.role === "reviewer" || user.role === "lead") return true;
  if (user.role === "affiliate") return asset.affiliateId !== null && asset.affiliateId === user.affiliateId;
  return asset.submitterId === user.id;
}
