"use client";

import { PanelLeftClose, PanelLeftOpen, WrenchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { navigationTrail, sidebarSections } from "@/components/app-shell/navigation";
import { useSidebarStore } from "@/components/app-shell/sidebar-store";
import { SelectField } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/api";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { useMyWorkshops } from "@/features/workshop-panel/api";
import { useWorkshopSelectionStore } from "@/features/workshop-panel/workshop-selection-store";
import { Link, usePathname } from "@/i18n/navigation";
import { STAFF_ROLES, type UserRole } from "@/lib/api/types";
import { cn } from "@/lib/utils";

function isStaffRole(role: UserRole): boolean {
  return STAFF_ROLES.some((staffRole) => staffRole === role);
}

function SidebarWorkshop() {
  const t = useTranslations("panel");
  const workshops = useMyWorkshops();
  const selectedId = useWorkshopSelectionStore((state) => state.workshopId);
  const select = useWorkshopSelectionStore((state) => state.select);

  if (!workshops.isSuccess || workshops.data.length === 0) {
    return null;
  }
  const current = workshops.data.find((item) => item.id === selectedId) ?? workshops.data[0];
  if (workshops.data.length === 1 || current === undefined) {
    return (
      <div className="grid gap-0.5 border-b px-4 py-3">
        <span className="text-xs text-muted-foreground">{t("workshopSwitcher")}</span>
        <span className="truncate text-sm font-medium">{current?.name}</span>
      </div>
    );
  }
  return (
    <div className="border-b px-4 py-3">
      <SelectField
        id="sidebar-workshop-switcher"
        label={t("workshopSwitcher")}
        value={current.id}
        onChange={(event) => select(event.target.value)}
      >
        {workshops.data.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </SelectField>
    </div>
  );
}

export function AppSidebar() {
  const t = useTranslations();
  const pathname = usePathname();
  const { data: user } = useCurrentUser();
  const collapsed = useSidebarStore((state) => state.collapsed);
  const toggle = useSidebarStore((state) => state.toggle);

  if (user === undefined) {
    return null;
  }
  const sections = sidebarSections(user.role);
  const activeHref = navigationTrail(sections, pathname)?.link.href ?? null;

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-muted/30 lg:flex",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <div className={cn("flex h-14 items-center border-b", collapsed ? "justify-center" : "px-4")}>
        <Link
          href="/"
          className="flex items-center gap-2 font-semibold"
          title={collapsed ? t("common.appName") : undefined}
        >
          <WrenchIcon aria-hidden="true" className="size-5" />
          <span className={collapsed ? "sr-only" : undefined}>{t("common.appName")}</span>
        </Link>
      </div>
      {isStaffRole(user.role) && !collapsed ? <SidebarWorkshop /> : null}
      <nav aria-label={t("navigation.label")} className="flex-1 overflow-y-auto px-2 py-2">
        {sections.map((section, index) => (
          <div key={section.heading ?? index} className="grid gap-0.5 py-2">
            {section.heading === null ? null : (
              <p
                className={cn(
                  "px-3 pb-1 text-xs font-medium text-muted-foreground",
                  collapsed && "sr-only",
                )}
              >
                {t(`sidebar.headings.${section.heading}`)}
              </p>
            )}
            <ul className="grid gap-0.5">
              {section.links.map((link) => {
                const isCurrent = link.href === activeHref;
                const Icon = link.icon;
                return (
                  <li key={link.key}>
                    <Link
                      href={link.href}
                      aria-current={isCurrent ? "page" : undefined}
                      title={collapsed ? t(`sidebar.links.${link.key}`) : undefined}
                      className={cn(
                        "flex h-9 items-center gap-3 rounded-lg text-sm transition-colors hover:bg-muted",
                        collapsed ? "justify-center" : "px-3",
                        isCurrent
                          ? "bg-muted font-medium text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      <span className={collapsed ? "sr-only" : "truncate"}>
                        {t(`sidebar.links.${link.key}`)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="grid gap-1 border-t p-2">
        {collapsed ? null : (
          <div className="grid gap-0.5 px-3 py-2">
            <span className="truncate text-sm font-medium">{user.full_name}</span>
            <span className="text-xs text-muted-foreground">{t(`roles.${user.role}`)}</span>
          </div>
        )}
        <LogoutButton
          iconOnly={collapsed}
          className={cn("h-9 w-full", collapsed ? "justify-center" : "justify-start")}
        />
        <Button
          variant="ghost"
          className={cn("h-9 w-full", collapsed ? "justify-center" : "justify-start")}
          aria-label={collapsed ? t("sidebar.expand") : undefined}
          title={collapsed ? t("sidebar.expand") : undefined}
          onClick={toggle}
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden="true" />
          ) : (
            <>
              <PanelLeftClose aria-hidden="true" />
              {t("sidebar.collapse")}
            </>
          )}
        </Button>
      </div>
    </aside>
  );
}
