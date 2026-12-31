import type { Role } from "@/lib/types";

export const AFFILIATES = [
  { id: "loanscout", name: "LoanScout", website: "loanscout.example" },
  { id: "cardwise", name: "CardWise", website: "cardwise.example" },
];

export const PEOPLE: {
  id: string;
  name: string;
  title: string;
  role: Role;
  affiliateId?: string;
  takesAds?: boolean;
}[] = [
  { id: "maya", name: "Maya Chen", title: "Marketer at ClearPath", role: "marketer" },
  { id: "theo", name: "Theo Grant", title: "Marketer at ClearPath", role: "marketer" },
  { id: "nina", name: "Nina Patel", title: "Affiliate at LoanScout", role: "affiliate", affiliateId: "loanscout" },
  { id: "omar", name: "Omar Haddad", title: "Affiliate at CardWise", role: "affiliate", affiliateId: "cardwise" },
  { id: "dana", name: "Dana Brooks", title: "Reviewer", role: "reviewer" },
  { id: "luis", name: "Luis Romero", title: "Reviewer", role: "reviewer" },
  { id: "priya", name: "Priya Shah", title: "Compliance lead", role: "lead", takesAds: false },
];
