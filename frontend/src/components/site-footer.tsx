import { WrenchIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";

export async function SiteFooter() {
  const t = await getTranslations();

  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
        <div className="grid gap-1">
          <span className="flex items-center gap-2 font-semibold text-foreground">
            <WrenchIcon aria-hidden="true" className="size-4" />
            {t("common.appName")}
          </span>
          <span>{t("footer.tagline")}</span>
        </div>
        <nav aria-label={t("footer.label")} className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/workshops" className="underline-offset-4 hover:underline">
            {t("home.findWorkshop")}
          </Link>
          <Link href="/login" className="underline-offset-4 hover:underline">
            {t("home.login")}
          </Link>
          <Link href="/register" className="underline-offset-4 hover:underline">
            {t("home.register")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
