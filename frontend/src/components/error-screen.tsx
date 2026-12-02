"use client";

import { RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { reportError } from "@/lib/monitoring";

function errorReference(error: unknown): string | null {
  if (error instanceof Error && "digest" in error && typeof error.digest === "string") {
    return error.digest;
  }
  return null;
}

export function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errorPage");
  const reference = errorReference(error);

  useEffect(() => {
    void reportError(error);
  }, [error]);

  return (
    <div className="mx-auto grid w-full max-w-xl justify-items-start gap-4 px-4 py-16">
      <span className="grid size-12 place-items-center rounded-full bg-destructive/10">
        <TriangleAlertIcon aria-hidden="true" className="size-6 text-red-700 dark:text-red-300" />
      </span>
      <h1 className="text-2xl font-semibold text-balance">{t("title")}</h1>
      <p className="text-muted-foreground">{t("description")}</p>
      {reference ? (
        <p className="text-xs text-muted-foreground">{t("reference", { reference })}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={retry}>
          <RotateCcwIcon aria-hidden="true" />
          {t("retry")}
        </Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          {t("backHome")}
        </Link>
      </div>
    </div>
  );
}
