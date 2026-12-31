import Link from "next/link";
import { buttonStyle } from "@/components/ui/button-style";

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-bold">This page isn&apos;t here</h1>
      <p className="mx-auto mt-2 max-w-md text-muted">
        It may have been cleared when the sample data was reset, or your demo role can&apos;t see it.
      </p>
      <Link href="/" className={buttonStyle({ look: "primary", className: "mt-5" })}>
        Choose a role
      </Link>
    </div>
  );
}
