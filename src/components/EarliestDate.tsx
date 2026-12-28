"use client";

import { useSyncExternalStore } from "react";
import { fill, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { earliestOrderDate, leadTimeTerms, longDate } from "@/lib/leadTime";
import { CalendarIcon } from "./icons";

// The earliest date depends on the current time, so it's only computed in the browser, never at prerender.
const noSubscribe = () => () => {};
export const useEarliestDate = () =>
  useSyncExternalStore(noSubscribe, () => earliestOrderDate(), () => undefined);

/**
 * "Si pides hoy, la fecha más próxima es el jueves, 24 de diciembre", from the same notice rules the cake
 * form enforces (src/lib/leadTime.ts). The pill keeps its size before the date appears, so nothing jumps.
 */
export function EarliestDate({
  lang,
  labels,
  className = "",
}: {
  lang: Locale;
  labels: Dictionary["earliest"];
  className?: string;
}) {
  const earliest = useEarliestDate();
  // Until the browser knows today's date, an invisible long sample date (a Wednesday in September, the
  // longest names in both languages) holds the pill's final size, so the photos below don't jump.
  const date = longDate(earliest ?? "2026-09-30", lang, { withYear: false });

  return (
    <p
      className={`inline-flex items-start gap-3 rounded-3xl bg-cream/80 px-5 py-3 text-left shadow-soft ring-1 ring-cocoa/10 ${className}`}
    >
      <CalendarIcon className="mt-0.5 size-5 shrink-0 text-berry" />
      <span
        className={`min-h-[2.75rem] transition-opacity duration-500 ${earliest ? "opacity-100" : "opacity-0"}`}
        aria-hidden={!earliest || undefined}
        data-earliest={earliest ?? ""}
      >
        <span className="block font-display font-semibold">{fill(labels.today, { date })}</span>
        <span className="block text-sm text-cocoa-soft">{fill(labels.bigCakes, leadTimeTerms)}</span>
      </span>
    </p>
  );
}
