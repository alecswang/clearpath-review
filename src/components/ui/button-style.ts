import { cva } from "class-variance-authority";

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
