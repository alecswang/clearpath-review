"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, invalid, Select } from "@/components/ui/field";
import { Card } from "@/components/ui/layout";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { addDays, toDateString } from "@/lib/dates";
import {
  AUDIENCE_LABEL,
  CHANNEL_LABEL,
  DURATION_LABEL,
  PRODUCT_LABEL,
  USUAL_DURATION,
  type Audience,
  type Channel,
  type Product,
} from "@/lib/types";
import { isRush } from "@/features/review/due-date";
import { plural } from "@/lib/utils";
import { wordingFor, type Wording } from "@/features/rules/wording";
import { submitAsset } from "./actions";
import { CopySource, type CopyValue } from "./copy-source";
import { ApprovedWording } from "./approved-wording";
import { PrecheckPanel } from "./precheck-panel";
import type { EarlierAd } from "./queries";
import { useDraftCheck } from "./use-draft-check";
import { useSavedDraft } from "./use-saved-draft";
import { draftToCheck, fieldErrors, newAsset, RUSH_REASON_NEEDED, type NewAssetInput } from "./validation";

const EMPTY_COPY: CopyValue = { body: "", sourceUrl: null, uploadId: null, fileName: null };
const EXAMPLE =
  "Subject: A simpler way to pay off your cards\n\nPersonal loans from $210 a month. Guaranteed approval in minutes!\n\nRates as low as 7.99% APR. Act now.";

type Details = Record<"title" | "product" | "channel" | "audience" | "launchDate" | "duration" | "rushReason", string>;

const EMPTY_DETAILS: Details = {
  title: "",
  product: "",
  channel: "",
  audience: "general",
  launchDate: "",
  duration: "",
  rushReason: "",
};

export function SubmitForm({
  userId,
  start,
  minDate,
  reviewDays,
  isAffiliate,
  wording,
}: {
  userId: string;
  start: EarlierAd | null;
  minDate: string;
  reviewDays: number;
  isAffiliate: boolean;
  wording: Wording[];
}) {
  const router = useRouter();
  const sending = useAction();
  const draftCheck = useDraftCheck();
  const [reading, setReading] = useState(false);
  const [details, setDetails] = useState<Details>({
    title: start?.title ?? "",
    product: start?.product ?? "",
    channel: start?.channel ?? "",
    audience: start?.audience ?? "general",
    launchDate: "",
    duration: start?.duration ?? "",
    rushReason: "",
  });
  // Once someone answers this themselves, changing the channel leaves it alone.
  const [choseDuration, setChoseDuration] = useState(false);
  const [copy, setCopy] = useState<CopyValue>({
    ...EMPTY_COPY,
    body: start?.body ?? "",
    uploadId: start?.uploadId ?? null,
    fileName: start?.fileName ?? null,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A new key remounts the ad box, which clears its file name and notes.
  const [formKey, setFormKey] = useState(0);

  const rush = details.launchDate >= minDate && isRush(details.launchDate, reviewDays);
  const draft = {
    ...details,
    rushReason: rush ? details.rushReason : null,
    body: copy.body,
    sourceUrl: copy.sourceUrl,
    uploadId: copy.uploadId,
  } as NewAssetInput;
  const startOver = () => {
    setDetails(EMPTY_DETAILS);
    setChoseDuration(false);
    setCopy(EMPTY_COPY);
    setErrors({});
    setFormKey((k) => k + 1);
  };
  const saved = useSavedDraft({
    name: `${userId}-${start?.id ?? "new"}`,
    draft: { details, copy, choseDuration },
    worthSaving: Boolean(details.title.trim() || copy.body.trim() || copy.uploadId),
    restore: (old) => {
      setDetails({ ...EMPTY_DETAILS, ...old.details });
      setCopy(old.copy);
      setChoseDuration(old.choseDuration);
      setFormKey((k) => k + 1);
    },
    clear: startOver,
  });
  const clearError = (field: string) =>
    setErrors((old) => Object.fromEntries(Object.entries(old).filter(([key]) => key !== field)));
  const set = (field: keyof Details) => (event: { target: { value: string } }) => {
    const next = { ...details, [field]: event.target.value };
    if (field === "duration") setChoseDuration(true);
    if (field === "channel" && !choseDuration) {
      next.duration = USUAL_DURATION[next.channel as Channel];
      clearError("duration");
    }
    setDetails(next);
    clearError(field);
  };
  const validate = (schema: typeof newAsset | typeof draftToCheck) => {
    const result = schema.safeParse(draft);
    const found: Record<string, string> = result.success ? {} : fieldErrors(result.error);
    if (schema === newAsset && rush && !details.rushReason.trim()) found.rushReason = RUSH_REASON_NEEDED;
    setErrors(found);
    const first = ["title", "product", "channel", "audience", "launchDate", "duration", "rushReason", "body"].find(
      (f) => found[f],
    );
    if (first) document.getElementById(first)?.focus();
    return Object.keys(found).length === 0;
  };
  const check = () => {
    if (validate(draftToCheck)) draftCheck.check(draft);
  };
  const fillExample = () => {
    setDetails({
      title: "January debt payoff email",
      product: "loan",
      channel: "email",
      audience: "general",
      launchDate: toDateString(addDays(new Date(), 10)),
      duration: "once",
      rushReason: "",
    });
    setCopy({ ...EMPTY_COPY, body: EXAMPLE });
    setErrors({});
    setFormKey((k) => k + 1);
  };
  const submit = () =>
    sending.run(
      () => submitAsset(draft),
      ({ id }) => {
        saved.forget();
        toast.success("Sent for review.");
        router.push(`/assets/${id}`);
      },
    );

  const stale = draftCheck.isStale(draft);
  const highLeft =
    draftCheck.result && !stale ? draftCheck.result.findings.filter((f) => f.severity === "high").length : 0;
  const disclosures = wordingFor(wording, {
    product: (details.product || null) as Product | null,
    audience: details.audience as Audience,
    isAffiliate,
  });

  return (
    <Saving when={sending.busy}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Card className="min-w-0 p-5 sm:p-6">
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (validate(newAsset)) submit();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="title" label="Name" error={errors.title}>
                <Input
                  id="title"
                  value={details.title}
                  onChange={set("title")}
                  placeholder="Spring card email"
                  {...invalid("title", errors.title)}
                />
              </Field>
              <Field id="product" label="Product" error={errors.product}>
                <Select
                  id="product"
                  value={details.product}
                  onChange={set("product")}
                  {...invalid("product", errors.product)}
                >
                  <option value="" disabled>
                    Choose one
                  </option>
                  {Object.entries(PRODUCT_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="channel" label="Where it runs" error={errors.channel}>
                <Select
                  id="channel"
                  value={details.channel}
                  onChange={set("channel")}
                  {...invalid("channel", errors.channel)}
                >
                  <option value="" disabled>
                    Choose one
                  </option>
                  {Object.entries(CHANNEL_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                id="audience"
                label="Who sees it"
                error={errors.audience}
                hint={
                  details.audience === "prescreened"
                    ? "People picked from credit bureau data. The ad needs an opt-out notice."
                    : undefined
                }
              >
                <Select
                  id="audience"
                  value={details.audience}
                  onChange={set("audience")}
                  {...invalid("audience", errors.audience)}
                >
                  {Object.entries(AUDIENCE_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="launchDate" label="Launch date" error={errors.launchDate}>
                <Input
                  id="launchDate"
                  type="date"
                  min={minDate}
                  value={details.launchDate}
                  onChange={set("launchDate")}
                  {...invalid("launchDate", errors.launchDate)}
                />
              </Field>
              <Field id="duration" label="How long it runs" error={errors.duration}>
                <Select
                  id="duration"
                  value={details.duration}
                  onChange={set("duration")}
                  {...invalid("duration", errors.duration)}
                >
                  <option value="" disabled>
                    Choose one
                  </option>
                  {Object.entries(DURATION_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              {rush && (
                <Field
                  id="rushReason"
                  label="Why can't it wait?"
                  className="sm:col-span-2"
                  error={errors.rushReason}
                  hint={`A review usually takes ${plural(reviewDays, "business day")}, and this launch is sooner. The reviewer sees your reason.`}
                >
                  <Input
                    id="rushReason"
                    value={details.rushReason}
                    onChange={set("rushReason")}
                    maxLength={300}
                    {...invalid("rushReason", errors.rushReason)}
                  />
                </Field>
              )}
            </div>
            <div className="mt-6 border-t border-line pt-5">
              {start?.missingFile && !copy.uploadId && (
                <p className="mb-3 rounded-md bg-medium-soft px-4 py-2.5 text-sm">
                  The earlier ad used a file someone else uploaded ({start.missingFile}). Upload it again if this ad
                  needs it.
                </p>
              )}
              <CopySource
                key={formKey}
                onBusy={setReading}
                value={copy}
                onChange={(value) => {
                  setCopy(value);
                  clearError("body");
                }}
                error={errors.body}
              />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button
                look={draftCheck.result && !stale ? "secondary" : "primary"}
                busy={draftCheck.busy}
                disabled={reading}
                onClick={check}
                data-tour="check"
              >
                {draftCheck.result ? "Check again" : "Check it now"}
              </Button>
              <Button
                type="submit"
                look={draftCheck.result && !stale ? "primary" : "secondary"}
                busy={sending.busy}
                disabled={draftCheck.busy || reading}
                data-tour="submit"
              >
                Submit for review
              </Button>
              {!copy.body && !copy.uploadId && !details.title && (
                <Button look="quiet" className="max-sm:px-0" onClick={fillExample} data-tour="example">
                  Fill in an example
                </Button>
              )}
              {highLeft > 0 && (
                <p className="text-sm text-high">
                  {highLeft === 1 ? "1 high-severity finding" : `${highLeft} high-severity findings`} to fix. The
                  reviewer will likely send it back.
                </p>
              )}
            </div>
          </form>
        </Card>
        <PrecheckPanel result={draftCheck.result} stale={stale} busy={draftCheck.busy}>
          <ApprovedWording
            disclosures={disclosures}
            copy={copy.body}
            onCopy={(body) => setCopy((now) => ({ ...now, body }))}
          />
        </PrecheckPanel>
      </div>
    </Saving>
  );
}
