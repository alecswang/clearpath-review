/** The monthly payment that pays off a loan in equal parts. */
export function monthlyPayment(amount: number, apr: number, months: number): number {
  const rate = apr / 1200;
  return rate === 0 ? amount / months : (amount * rate) / (1 - (1 + rate) ** -months);
}

export const dollarsAndCents = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
