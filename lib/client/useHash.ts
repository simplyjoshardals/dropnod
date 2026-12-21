"use client";

import { useSyncExternalStore } from "react";

const subscribe = (callback: () => void) => {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
};
const read = (): string | undefined => window.location.hash;
const onServer = (): string | undefined => undefined;

/** The part of the address from # on. "" when there is none, and undefined on the server and during hydration. */
export const useHash = () => useSyncExternalStore(subscribe, read, onServer);
