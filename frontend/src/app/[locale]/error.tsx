"use client";

import { ErrorScreen } from "@/components/error-screen";
import { PublicHeader } from "@/components/public-header";

export default function LocaleError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="flex flex-1 flex-col justify-center">
        <ErrorScreen error={error} retry={retry} />
      </main>
    </>
  );
}
