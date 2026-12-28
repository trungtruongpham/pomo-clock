"use client";

import { useState } from "react";
import type { ActionResponse } from "@/types/actions";

/** Runs a server action and returns its error message, or null when it worked. */
export function useAction() {
  const [isPending, setIsPending] = useState(false);

  async function run(action: () => Promise<ActionResponse>): Promise<string | null> {
    setIsPending(true);
    try {
      const result = await action();
      return result.success ? null : (result.error ?? "Something went wrong.");
    } catch (err) {
      console.error("Error running action:", err);
      return "Couldn't reach the server. Check your connection and try again.";
    } finally {
      setIsPending(false);
    }
  }

  return { isPending, run };
}
