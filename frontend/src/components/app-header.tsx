"use client";

import { MenuIcon, WrenchIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Breadcrumbs } from "@/components/app-shell/breadcrumbs";
import { Button, buttonVariants } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/api";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { Link, usePathname } from "@/i18n/navigation";
import type { StaticAppPathname } from "@/i18n/routing";
import type { UserRole } from "@/lib/api/types";

type NavigationItem = {
  href: StaticAppPathname;
  labelKey:
    | "account"
    | "vehicles"
    | "appointments"
    | "orders"
    | "workshopPanel"
    | "users"
    | "adminWorkshops";
  roles: readonly UserRole[] | null;
  activePrefix: string;
};

const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  {
    href: "/appointments",
    labelKey: "appointments",
    roles: null,
    activePrefix: "/appointments",
  },
  { href: "/orders", labelKey: "orders", roles: ["CLIENT"], activePrefix: "/orders" },
  { href: "/vehicles", labelKey: "vehicles", roles: null, activePrefix: "/vehicles" },
  {
    href: "/panel/dashboard",
    labelKey: "workshopPanel",
    roles: ["MANAGER"],
    activePrefix: "/panel",
  },
  {
    href: "/panel/calendar",
    labelKey: "workshopPanel",
    roles: ["MECHANIC"],
    activePrefix: "/panel",
  },
  {
    href: "/admin/workshops",
    labelKey: "adminWorkshops",
    roles: ["ADMIN"],
    activePrefix: "/admin/workshops",
  },
  { href: "/admin/users", labelKey: "users", roles: ["ADMIN"], activePrefix: "/admin/users" },
  { href: "/account", labelKey: "account", roles: null, activePrefix: "/account" },
];

const MOBILE_MENU_ID = "mobile-navigation";

export function AppHeader() {
  const t = useTranslations();
  const pathname = usePathname();
  const { data: user } = useCurrentUser();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPathname, setMenuPathname] = useState(pathname);
  const visibleItems = NAVIGATION_ITEMS.filter(
    (item) => item.roles === null || (user !== undefined && item.roles.includes(user.role)),
  );

  if (menuPathname !== pathname) {
    setMenuPathname(pathname);
    setIsMenuOpen(false);
  }

  return (
    <header
      className="border-b bg-background lg:sticky lg:top-0 lg:z-30"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setIsMenuOpen(false);
        }
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 lg:h-14 lg:max-w-none lg:px-8 lg:py-0">
        <Link href="/" className="flex items-center gap-2 font-semibold lg:hidden">
          <WrenchIcon aria-hidden="true" className="size-5" />
          {t("common.appName")}
        </Link>
        <div className="hidden min-w-0 lg:block">
          <Breadcrumbs />
        </div>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <Button
            variant="ghost"
            size="icon-lg"
            className="lg:hidden"
            aria-expanded={isMenuOpen}
            aria-controls={isMenuOpen ? MOBILE_MENU_ID : undefined}
            aria-label={t(isMenuOpen ? "navigation.closeMenu" : "navigation.openMenu")}
            onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
          >
            {isMenuOpen ? <XIcon aria-hidden="true" /> : <MenuIcon aria-hidden="true" />}
          </Button>
        </div>
      </div>
      {isMenuOpen ? (
        <nav
          id={MOBILE_MENU_ID}
          aria-label={t("navigation.label")}
          className="border-t px-4 py-3 lg:hidden"
        >
          <div className="grid gap-1">
            {visibleItems.map((item) => {
              const isCurrent = pathname.startsWith(item.activePrefix);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  className={buttonVariants({
                    variant: isCurrent ? "secondary" : "ghost",
                    size: "lg",
                    className: "h-11 w-full justify-start text-base",
                  })}
                >
                  {t(`navigation.${item.labelKey}`)}
                </Link>
              );
            })}
            <LogoutButton className="h-11 w-full justify-start text-base" />
          </div>
        </nav>
      ) : null}
    </header>
  );
}
