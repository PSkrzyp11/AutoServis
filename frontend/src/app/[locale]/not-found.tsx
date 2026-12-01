import { MapPinOffIcon, SearchIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PublicHeader } from "@/components/public-header";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFoundPage() {
  const t = await getTranslations("notFound");

  return (
    <>
      <PublicHeader />
      <main
        id="main-content"
        className="mx-auto grid w-full max-w-xl flex-1 content-center justify-items-start gap-4 px-4 py-16"
      >
        <span className="grid size-12 place-items-center rounded-full bg-muted">
          <MapPinOffIcon aria-hidden="true" className="size-6 text-muted-foreground" />
        </span>
        <p className="text-sm font-medium text-muted-foreground">{t("code")}</p>
        <h1 className="text-2xl font-semibold text-balance">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/" className={buttonVariants()}>
            {t("backHome")}
          </Link>
          <Link href="/workshops" className={buttonVariants({ variant: "outline" })}>
            <SearchIcon aria-hidden="true" />
            {t("findWorkshop")}
          </Link>
        </div>
      </main>
    </>
  );
}
