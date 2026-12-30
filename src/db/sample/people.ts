import type { Role } from "@/lib/types";

export const AFFILIATES = [
  { id: "loanscout", name: "LoanScout", website: "loanscout.example" },
  { id: "cardwise", name: "CardWise", website: "cardwise.example" },
];

export const PEOPLE: { id: string; name: string; title: string; role: Role; affiliateId?: string }[] = [
  { id: "maya", name: "Maya Chen", title: "Marketing manager", role: "marketer" },
  { id: "theo", name: "Theo Grant", title: "Email marketer", role: "marketer" },
  { id: "nina", name: "Nina Patel", title: "Partnerships editor", role: "affiliate", affiliateId: "loanscout" },
  { id: "omar", name: "Omar Haddad", title: "Content lead", role: "affiliate", affiliateId: "cardwise" },
  { id: "dana", name: "Dana Brooks", title: "Compliance reviewer", role: "reviewer" },
  { id: "luis", name: "Luis Romero", title: "Compliance reviewer", role: "reviewer" },
  { id: "priya", name: "Priya Shah", title: "Head of marketing compliance", role: "lead" },
];
