const KEY = "clearpath-queue";

interface Place {
  /** The queue's address with its filters. */
  href: string;
  ids: string[];
}

function read(): Place {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "") as Place;
  } catch {
    return { href: "/queue", ids: [] };
  }
}

/** Remembers the list a reviewer is working through, so "Queue" and the next asset follow their filters. */
export const queuePlace = {
  save: (place: Place) => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(place));
    } catch {
      // Storage can be blocked. The queue then goes by due date.
    }
  },
  href: () => read().href,
  /** What to open after this asset: the rest of the list, then the ones that were skipped. */
  after: (assetId: string): string[] => {
    const { ids } = read();
    const at = ids.indexOf(assetId);
    return at === -1 ? ids : [...ids.slice(at + 1), ...ids.slice(0, at)];
  },
};
