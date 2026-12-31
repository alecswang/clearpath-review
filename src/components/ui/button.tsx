import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonStyle = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-md font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      look: {
        primary: "bg-accent text-white hover:bg-accent-dark",
        secondary: "border border-line-strong bg-surface text-ink hover:bg-subtle",
        quiet: "text-accent hover:bg-accent-soft",
        danger: "border border-high/40 bg-surface text-high hover:bg-high-soft",
      },
      size: { normal: "min-h-10 px-4 text-sm", small: "min-h-10 sm:min-h-8 px-2.5 text-[0.8125rem]" },
    },
    defaultVariants: { look: "secondary", size: "normal" },
  },
);

export function Button({ look, size, busy, className, children, disabled, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof buttonStyle> & { busy?: boolean }) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={cn(buttonStyle({ look, size }), className)} {...props}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
