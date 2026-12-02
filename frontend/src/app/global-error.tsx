"use client";

import "./globals.css";

import { RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { buttonVariants } from "@/components/ui/button";
import { routing } from "@/i18n/routing";
import { reportError } from "@/lib/monitoring";

import messages from "../../messages/pl.json";

const texts = messages.errorPage;

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    void reportError(error);
  }, [error]);

  return (
    <html lang={routing.defaultLocale} className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <title>{texts.title}</title>
        <main className="mx-auto grid w-full max-w-xl flex-1 content-center justify-items-start gap-4 px-4 py-16">
          <span className="grid size-12 place-items-center rounded-full bg-destructive/10">
            <TriangleAlertIcon aria-hidden="true" className="size-6 text-red-700" />
          </span>
          <h1 className="text-2xl font-semibold text-balance">{texts.title}</h1>
          <p className="text-muted-foreground">{texts.description}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonVariants()} onClick={retry}>
              <RotateCcwIcon aria-hidden="true" />
              {texts.retry}
            </button>
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              {texts.backHome}
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
