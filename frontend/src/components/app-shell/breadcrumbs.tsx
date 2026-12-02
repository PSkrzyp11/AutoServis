"use client";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { navigationTrail, sidebarSections } from "@/components/app-shell/navigation";
import { useCurrentUser } from "@/features/auth/api";
import { Link, usePathname } from "@/i18n/navigation";

export function Breadcrumbs() {
  const t = useTranslations("sidebar");
  const pathname = usePathname();
  const { data: user } = useCurrentUser();

  if (user === undefined) {
    return null;
  }
  const trail = navigationTrail(sidebarSections(user.role), pathname);
  if (trail === null) {
    return null;
  }
  const linkLabel = t(`links.${trail.link.key}`);

  return (
    <nav aria-label={t("trail")} className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {trail.heading === null ? null : (
          <li className="flex items-center gap-1.5">
            <span>{t(`headings.${trail.heading}`)}</span>
            <ChevronRight aria-hidden="true" className="size-4" />
          </li>
        )}
        {trail.detail === null ? (
          <li>
            <span aria-current="page" className="font-medium text-foreground">
              {linkLabel}
            </span>
          </li>
        ) : (
          <>
            <li className="flex items-center gap-1.5">
              <Link href={trail.link.href} className="hover:text-foreground hover:underline">
                {linkLabel}
              </Link>
              <ChevronRight aria-hidden="true" className="size-4" />
            </li>
            <li>
              <span aria-current="page" className="font-medium text-foreground">
                {t(`details.${trail.detail}`)}
              </span>
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}
