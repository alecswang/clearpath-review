"use client";

import { createContext, useContext, type ReactNode } from "react";

const Context = createContext(false);

/** True while a save is on its way. Fields and buttons lock, so nothing typed in the meantime can get lost. */
export const useSaving = () => useContext(Context);

export function Saving({ when, children }: { when: boolean; children: ReactNode }) {
  const outer = useSaving();
  return <Context.Provider value={outer || when}>{children}</Context.Provider>;
}
