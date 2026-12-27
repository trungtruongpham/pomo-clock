"use client";

import { useEffect, useState } from "react";
import { toLocalDateString } from "@/lib/local-date";

/**
 * Today's date where the user is, or null until the page has loaded. The server does
 * not know the user's time zone, so it cannot work this out.
 */
export function useToday(): string | null {
  const [today, setToday] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setToday(toLocalDateString(new Date()));
    update();

    // A tab left open overnight should not keep showing yesterday
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  return today;
}
