"use client";

import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";

import { LoadingState } from "@/components/loading-state";
import { SelectField } from "@/components/native-select";
import { StatusMessage } from "@/components/status-message";
import { buttonVariants } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/api";
import { useMyWorkshops } from "@/features/workshop-panel/api";
import { useWorkshopSelectionStore } from "@/features/workshop-panel/workshop-selection-store";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link, usePathname } from "@/i18n/navigation";
import type { StaticAppPathname } from "@/i18n/routing";
import type { WorkshopSummary } from "@/lib/api/types";

type PanelContextValue = {
  workshop: WorkshopSummary;
  canManage: boolean;
};

const PanelContext = createContext<PanelContextValue | null>(null);

export function usePanelWorkshop(): PanelContextValue {
  const value = useContext(PanelContext);
  if (value === null) {
    throw new Error("usePanelWorkshop must be used inside PanelShell");
  }
  return value;
}

type PanelTab = {
  href: StaticAppPathname;
  labelKey:
    | "dashboard"
    | "calendar"
    | "orders"
    | "inventory"
    | "invoices"
    | "workshop"
    | "bays"
    | "services"
    | "team";
  managerOnly?: boolean;
};

const PANEL_TABS: readonly PanelTab[] = [
  { href: "/panel/dashboard", labelKey: "dashboard", managerOnly: true },
  { href: "/panel/calendar", labelKey: "calendar" },
  { href: "/panel/orders", labelKey: "orders" },
  { href: "/panel/inventory", labelKey: "inventory" },
  { href: "/panel/invoices", labelKey: "invoices" },
  { href: "/panel/workshop", labelKey: "workshop" },
  { href: "/panel/bays", labelKey: "bays" },
  { href: "/panel/services", labelKey: "services" },
  { href: "/panel/team", labelKey: "team" },
];

function PanelTabs({ canManage }: { canManage: boolean }) {
  const t = useTranslations("panel");
  const pathname = usePathname();
  const tabs = PANEL_TABS.filter((tab) => canManage || !tab.managerOnly);
  const currentTabRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    currentTabRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <nav
      aria-label={t("sectionsLabel")}
      className="-mx-4 flex [scrollbar-width:none] gap-1 overflow-x-auto border-b px-4 pb-2 md:mx-0 md:flex-wrap md:px-0 lg:hidden [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => {
        const isCurrent = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            ref={isCurrent ? currentTabRef : undefined}
            aria-current={isCurrent ? "page" : undefined}
            className={buttonVariants({
              variant: isCurrent ? "secondary" : "ghost",
              size: "sm",
              className: "shrink-0",
            })}
          >
            {t(`tabs.${tab.labelKey}`)}
          </Link>
        );
      })}
    </nav>
  );
}

export function PanelShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { data: user } = useCurrentUser();
  const workshops = useMyWorkshops();
  const selectedWorkshopId = useWorkshopSelectionStore((state) => state.workshopId);
  const selectWorkshop = useWorkshopSelectionStore((state) => state.select);

  if (workshops.isPending) {
    return <LoadingState label={t("common.loading")} />;
  }
  if (workshops.isError) {
    return <StatusMessage tone="error" message={errorMessage(workshops.error)} />;
  }

  const workshop =
    workshops.data.find((item) => item.id === selectedWorkshopId) ?? workshops.data[0];
  if (workshop === undefined) {
    return <StatusMessage tone="info" message={t("panel.noWorkshops")} />;
  }
  const canManage = user?.role === "MANAGER";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold">{t("panel.title")}</h1>
          <p className="text-muted-foreground">
            {workshop.name}, {workshop.city}
          </p>
        </div>
        {workshops.data.length > 1 ? (
          <div className="lg:hidden">
            <SelectField
              id="workshop-switcher"
              label={t("panel.workshopSwitcher")}
              value={workshop.id}
              onChange={(event) => selectWorkshop(event.target.value)}
            >
              {workshops.data.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </div>
        ) : null}
      </header>
      {canManage ? null : <StatusMessage tone="info" message={t("panel.readOnly")} />}
      <PanelTabs canManage={canManage} />
      <PanelContext.Provider value={{ workshop, canManage }}>{children}</PanelContext.Provider>
    </div>
  );
}
