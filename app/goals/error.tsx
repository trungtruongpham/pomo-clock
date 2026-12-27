"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { Button } from "@/components/ui/button";

export default function GoalsError({ reset }: { reset: () => void }) {
  const router = useRouter();

  function retry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <h1 className="text-xl font-semibold text-foreground">
        Your goals couldn&apos;t be loaded
      </h1>
      <p className="text-muted-foreground">Nothing was lost. Please try again.</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
