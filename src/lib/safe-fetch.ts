import "server-only";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { Parser } from "htmlparser2";
import ipaddr from "ipaddr.js";
import { UserError } from "./errors";

const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

/** Only ordinary public internet addresses are allowed. */
export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

export function parsePublicUrl(value: string): URL {
  let url: URL;
  try {
    const typed = value.trim();
    // People often type example.com/offer without the start.
    url = new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new UserError("Enter a full web address, such as https://example.com/offer.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new UserError("The address must start with http or https.");
  if (url.username || url.password) throw new UserError("The address can't include a username or password.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    ipaddr.isValid(host) ? !isPublicAddress(host) : !host.includes(".") || /\.(local|internal|localhost)$/i.test(host)
  ) {
    throw new UserError("That address isn't a public web page.");
  }
  if (url.port) throw new UserError("The address can't include a port number.");
  return url;
}

/** Checks the address at connection time, so a name can't pass a check and then point somewhere private. */
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new Error("Address is not public"), { code: "ENOTPUBLIC" }), "", 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: typeof addresses) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function request(url: URL): Promise<{ status: number; location?: string; type: string; body: string }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(
      url,
      {
        lookup: publicOnlyLookup,
        headers: { "user-agent": "ClearPathReview/1.0", accept: "text/html,text/plain", "accept-encoding": "identity" },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) req.destroy(new UserError("That page is too large to read."));
          else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          clearTimeout(timer);
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location,
            type: res.headers["content-type"] ?? "",
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    const timer = setTimeout(() => req.destroy(new UserError("That page took too long to answer.")), TIMEOUT_MS);
    req.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

/** Fetches a public page and returns its visible text. */
export async function fetchPageText(address: string): Promise<string> {
  let url = parsePublicUrl(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response;
    try {
      response = await request(url);
    } catch (error) {
      if (error instanceof UserError) throw error;
      throw new UserError("Couldn't open that page. Check the address, or paste the text instead.");
    }
    if (response.status >= 300 && response.status < 400 && response.location) {
      url = parsePublicUrl(new URL(response.location, url).toString());
      continue;
    }
    if (response.status !== 200) throw new UserError(`That page answered with error ${response.status}.`);
    if (!/text\/(html|plain)|application\/xhtml/i.test(response.type))
      throw new UserError("That address isn't a web page. Upload the file instead.");
    const text = htmlToText(response.body);
    if (!text) throw new UserError("That page has no readable text. It may load its content with scripts.");
    return text;
  }
  throw new UserError("That page redirects too many times.");
}

const UNREAD = new Set(["script", "style", "noscript", "template", "svg", "head", "title", "iframe"]);
const BREAKS = new Set([
  "br",
  "p",
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "nav",
  "aside",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "ul",
  "ol",
  "table",
  "tr",
  "blockquote",
  "hr",
  "form",
  "dl",
  "dt",
  "dd",
  "figure",
  "figcaption",
]);
/** These style part of a word or number, such as 8<sup>.99</sup>%, so they add no space. */
const INLINE = new Set(["b", "strong", "i", "em", "u", "sup", "sub", "small", "mark", "font"]);

/** Far deeper than any real page. Broken pages that nest without end would take minutes to read. */
const MAX_DEPTH = 1_000;

interface Shown {
  gone: boolean;
  invisible: boolean;
  tiny: boolean;
}

/** What inline styles do to an element. Children can undo "visibility" and "font-size", but not the others. */
function shownAs(attributes: Record<string, string>, parent: Shown): Shown {
  const style = new Map(
    (attributes.style ?? "")
      .toLowerCase()
      .split(";")
      .map((rule) => {
        const [name, ...value] = rule.split(":");
        return [name.trim(), value.join(":").replace("!important", "").trim()] as const;
      }),
  );
  const visibility = style.get("visibility");
  const size = style.get("font-size");
  return {
    gone:
      parent.gone ||
      "hidden" in attributes ||
      style.get("display") === "none" ||
      parseFloat(style.get("opacity") ?? "1") === 0,
    invisible: visibility ? visibility === "hidden" || visibility === "collapse" : parent.invisible,
    tiny: size ? parseFloat(size) === 0 : parent.tiny,
  };
}

/** The words a visitor can see. Hidden words are left out, so a hidden disclosure doesn't count as shown. Reads inline styles, not style sheets. */
export function htmlToText(html: string): string {
  const parts: string[] = [];
  const open: Shown[] = [{ gone: false, invisible: false, tiny: false }];
  const gap = (name: string) => parts.push(BREAKS.has(name) ? "\n" : INLINE.has(name) ? "" : " ");
  const parser = new Parser({
    onopentag(name, attributes) {
      if (open.length > MAX_DEPTH) throw new UserError("That page is built in a way that can't be read.");
      gap(name);
      const shown = shownAs(attributes, open[open.length - 1]);
      open.push(UNREAD.has(name) ? { ...shown, gone: true } : shown);
    },
    ontext(text) {
      const { gone, invisible, tiny } = open[open.length - 1];
      if (!gone && !invisible && !tiny) parts.push(text);
    },
    onclosetag(name) {
      open.pop();
      gap(name);
    },
  });
  parser.end(html);
  return parts
    .join("")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
