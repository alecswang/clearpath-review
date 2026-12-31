"use client";

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useSaving } from "./saving";

const control =
  "w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted/70 aria-invalid:border-high sm:text-[0.9375rem]";

export function Input({ className, readOnly, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-10", className)} readOnly={useSaving() || readOnly} {...props} />;
}
export function Textarea({ className, readOnly, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(control, "block py-2 leading-relaxed", className)}
      readOnly={useSaving() || readOnly}
      {...props}
    />
  );
}
export function Select({ className, disabled, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(control, "select-arrow h-10 pr-9", className)}
      disabled={useSaving() || disabled}
      {...props}
    />
  );
}

/** A label, its control, and either a hint or an error below it. */
export function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-high">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-[0.8125rem] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
export const invalid = (id: string, error?: string) =>
  error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};
