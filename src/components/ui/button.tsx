"use client";

import type { VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { buttonStyle } from "./button-style";
import { useSaving } from "./saving";

export function Button({
  look,
  size,
  busy,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonStyle> & { busy?: boolean }) {
  const saving = useSaving();
  // Turning a button off drops the keyboard focus. It comes back once the button works again.
  const ref = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);
  const off = Boolean(disabled || busy || saving);
  useLayoutEffect(() => {
    if (off) focused.current ||= document.activeElement === ref.current;
    else {
      if (focused.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
      focused.current = false;
    }
  }, [off]);
  return (
    <button
      type={type}
      ref={ref}
      disabled={off}
      aria-busy={busy || undefined}
      className={cn(buttonStyle({ look, size }), className)}
      {...props}
    >
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
