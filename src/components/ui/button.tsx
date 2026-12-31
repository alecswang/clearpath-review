"use client";

import type { VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { buttonStyle } from "./button-style";
import { useSaving } from "./saving";

export function Button({ look, size, busy, className, children, disabled, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof buttonStyle> & { busy?: boolean }) {
  const saving = useSaving();
  return (
    <button type={type} disabled={disabled || busy || saving} aria-busy={busy || undefined} className={cn(buttonStyle({ look, size }), className)} {...props}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
