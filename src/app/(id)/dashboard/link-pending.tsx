"use client";

import { useLinkStatus } from "next/link";

/** A small pulsing dot inside a <Link> while the page it opens is loading. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`ops-pending ${pending ? "is-pending" : ""}`} />;
}
