"use client";

import { X } from "lucide-react";
import { Dialog as Radix } from "radix-ui";
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Saving } from "./saving";

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  wide,
  busy = false,
  losesText = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  wide?: boolean;
  /** Stays open while a save is on its way, so the save can't close what's opened next. */
  busy?: boolean;
  /** Closing it throws away what was typed. Once someone types, only its buttons close it. */
  losesText?: boolean;
  children: ReactNode;
}) {
  const opener = useRef<HTMLElement | null>(null);
  const typed = useRef(false);
  const keep = (event: Event) => losesText && typed.current && event.preventDefault();
  return (
    <Radix.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-ink/40" />
        <Radix.Content
          // Opening one from a button outside it means focus has to be put back by hand.
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
          // The guided tour and messages sit on top of dialogs. Using them doesn't count as clicking away.
          onInteractOutside={(event) => {
            keep(event);
            if ((event.target as HTMLElement).closest("[data-tour-layer], [data-sonner-toast]")) event.preventDefault();
          }}
          onEscapeKeyDown={keep}
          onInput={() => {
            typed.current = true;
          }}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed inset-x-3 top-1/2 z-50 mx-auto max-h-[calc(100dvh-2rem)] -translate-y-1/2 overflow-y-auto rounded-lg bg-surface p-5 shadow-xl sm:p-6",
            wide ? "max-w-3xl" : "max-w-lg",
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Radix.Title className="text-lg font-bold">{title}</Radix.Title>
              {description && <Radix.Description className="mt-1 text-sm text-muted">{description}</Radix.Description>}
            </div>
            <Radix.Close
              disabled={busy}
              className="-mt-1 -mr-1 rounded p-2 text-muted hover:bg-subtle disabled:opacity-50"
              aria-label="Close"
            >
              <X className="size-4" />
            </Radix.Close>
          </div>
          <Saving when={busy}>{children}</Saving>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
