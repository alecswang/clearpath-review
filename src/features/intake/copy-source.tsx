"use client";

import { FileText, Globe, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, invalid, Textarea } from "@/components/ui/field";
import { useSaving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { cn } from "@/lib/utils";
import { readWebPage, uploadFile } from "./actions";
import { MAX_FILE_BYTES } from "./validation";
import { useUndo } from "./use-undo";

export interface CopyValue {
  body: string;
  sourceUrl: string | null;
  uploadId: string | null;
  fileName: string | null;
}

type Source = "text" | "file" | "url";
const SOURCES = [
  { id: "text" as const, label: "Paste", icon: FileText },
  { id: "file" as const, label: "Upload", icon: Upload },
  { id: "url" as const, label: "Web page", icon: Globe },
];

/** The ad itself: typed in, uploaded or read from a page. The words always end up in an editable box. */
export function CopySource({
  value,
  onChange,
  onBusy,
  error,
}: {
  value: CopyValue;
  onChange: (value: CopyValue) => void;
  onBusy: (busy: boolean) => void;
  error?: string;
}) {
  const { busy, run } = useAction();
  const saving = useSaving();
  const locked = busy || saving;
  // Sending or checking the ad now would leave out what's still being read.
  useEffect(() => onBusy(busy), [busy, onBusy]);
  const [source, setSource] = useState<Source>(value.uploadId ? "file" : "text");
  const [address, setAddress] = useState(value.sourceUrl ?? "");
  const [note, setNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const undoable = useUndo(value.body);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const offerUndo = (message: string, before: CopyValue, next: CopyValue) => {
    if (before.body.trim())
      undoable(message, next.body, () => {
        // A file attached since then isn't part of what's being undone.
        const { uploadId, fileName } = latest.current;
        onChange(uploadId === next.uploadId ? before : { ...before, sourceUrl: null, uploadId, fileName });
        setNote(null);
      });
  };
  const upload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return void toast.error("That file is over 4 MB. Try a smaller one.");
    const form = new FormData();
    form.set("file", file);
    run(
      () => uploadFile(form),
      (result) => {
        // Approved wording can be added while the file is being read.
        const before = latest.current;
        const next = {
          body: result.text || before.body,
          sourceUrl: null,
          uploadId: result.uploadId,
          fileName: result.fileName,
        };
        if (result.text) offerUndo("Your file's words replaced the text.", before, next);
        onChange(next);
        setNote(
          result.problem ?? "Claude read these words from your file. Check them against the ad and fix any mistakes.",
        );
      },
    );
  };
  const read = () =>
    !locked &&
    run(
      () => readWebPage(address),
      (text) => {
        const before = latest.current;
        const next = { ...before, body: text, sourceUrl: address.trim() };
        offerUndo("The page's words replaced the text.", before, next);
        onChange(next);
        setNote("This is all the text on the page. Delete the menus and footers so only the ad is left.");
      },
    );

  return (
    <div>
      <p className="mb-1 text-sm font-semibold" id="source-label">
        The ad
      </p>
      <div
        role="group"
        aria-labelledby="source-label"
        className="mb-3 inline-flex rounded-md border border-line-strong p-0.5"
      >
        {SOURCES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={source === id}
            onClick={() => setSource(id)}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded px-3 text-sm font-semibold",
              source === id ? "bg-accent-soft text-accent-dark" : "text-muted hover:text-ink",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      {source === "file" && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!locked) upload(e.dataTransfer.files[0]);
          }}
          className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-line-strong bg-subtle/60 p-4"
        >
          <input
            ref={picker}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {value.uploadId ? (
            <>
              <p className="text-sm font-semibold break-all">{value.fileName ?? "Uploaded file"}</p>
              <span className="flex gap-2">
                <Button size="small" busy={busy} onClick={() => picker.current?.click()}>
                  Replace
                </Button>
                <Button
                  size="small"
                  look="quiet"
                  disabled={busy}
                  onClick={() => onChange({ ...value, uploadId: null, fileName: null })}
                >
                  <Trash2 className="size-3.5" aria-hidden /> Remove
                </Button>
              </span>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                {busy
                  ? "Uploading and reading the words. This can take 20 seconds."
                  : "PNG, JPG, WebP or PDF, up to 4 MB."}
              </p>
              <Button size="small" busy={busy} onClick={() => picker.current?.click()}>
                Choose a file
              </Button>
            </>
          )}
        </div>
      )}

      {source !== "file" && value.uploadId && (
        <p className="mb-3 flex items-center justify-between gap-2 rounded-md border border-line py-1.5 pr-1.5 pl-3 text-sm">
          <span className="min-w-0 truncate">
            <span className="text-muted">Attached: </span>
            <span className="font-semibold">{value.fileName ?? "Uploaded file"}</span>
          </span>
          <Button size="small" look="quiet" onClick={() => onChange({ ...value, uploadId: null, fileName: null })}>
            <Trash2 className="size-3.5" aria-hidden /> Remove
          </Button>
        </p>
      )}

      {source === "url" && (
        <div className="mb-3 flex gap-2">
          <Input
            inputMode="url"
            aria-label="Web address"
            placeholder="https://"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (address.trim()) read();
              }
            }}
          />
          <Button className="h-10" busy={busy} disabled={!address.trim()} onClick={read}>
            Read page
          </Button>
        </div>
      )}

      <Field id="body" label={source === "text" ? "Ad text" : "Words in the ad"} hint={note} error={error}>
        <Textarea
          id="body"
          rows={11}
          readOnly={busy}
          aria-busy={busy}
          value={value.body}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
          className="font-copy text-[1.0625rem]"
          {...invalid("body", error)}
        />
      </Field>
    </div>
  );
}
