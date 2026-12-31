import "server-only";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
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
    url = new URL(value.trim());
  } catch {
    throw new UserError("Enter a full web address, such as https://example.com/offer.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UserError("The address must start with http or https.");
  if (url.username || url.password) throw new UserError("The address can't include a username or password.");
  if (url.port) throw new UserError("The address can't include a port number.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) ? !isPublicAddress(host) : !host.includes(".") || /\.(local|internal|localhost)$/i.test(host)) {
    throw new UserError("That address isn't a public web page.");
  }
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
      { lookup: publicOnlyLookup, headers: { "user-agent": "ClearPathReview/1.0", accept: "text/html,text/plain", "accept-encoding": "identity" } },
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
    if (!/text\/(html|plain)|application\/xhtml/i.test(response.type)) throw new UserError("That address isn't a web page. Upload the file instead.");
    const text = htmlToText(response.body);
    if (!text) throw new UserError("That page has no readable text. It may load its content with scripts.");
    return text;
  }
  throw new UserError("That page redirects too many times.");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "\u2013", mdash: "\u2014", rsquo: "\u2019", lsquo: "\u2018", ldquo: "\u201c", rdquo: "\u201d", copy: "\u00a9", reg: "\u00ae", trade: "\u2122", hellip: "\u2026" };

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const HIDDEN_STYLE = /style\s*=\s*("[^"]*|'[^']*|\S*?)(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d])|opacity\s*:\s*0(?![.\d]))/i;
const isHidden = (attributes: string) => HIDDEN_STYLE.test(attributes) || /(?:^|\s)hidden(?=[\s=/]|$)/i.test(attributes.replace(/"[^"]*"|'[^']*'/g, ""));

/** Drops elements a visitor can't see, so a hidden disclosure doesn't count as shown. Reads inline styles, not style sheets. */
function dropHidden(html: string): string {
  let kept = "";
  let from = 0;
  let inside: { name: string; depth: number } | null = null;
  for (const tag of html.matchAll(/<(\/?)([a-z][\w-]*)([^<>]*)>/gi)) {
    const name = tag[2].toLowerCase();
    if (inside) {
      if (name !== inside.name || tag[3].endsWith("/")) continue;
      inside.depth += tag[1] ? -1 : 1;
      if (inside.depth === 0) {
        inside = null;
        from = tag.index + tag[0].length;
      }
    } else if (!tag[1] && !VOID.has(name) && isHidden(tag[3])) {
      kept += `${html.slice(from, tag.index)} `;
      inside = { name, depth: 1 };
    }
  }
  return inside ? kept : kept + html.slice(from);
}

export function htmlToText(html: string): string {
  return dropHidden(html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " "))
    .replace(/<(?:br|\/?(?:p|div|section|article|header|footer|main|nav|aside|h[1-6]|li|ul|ol|table|tr|blockquote))\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
      const code = name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
