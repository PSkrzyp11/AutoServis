import {
  Building2,
  CalendarDays,
  CalendarRange,
  Car,
  ClipboardList,
  FileText,
  LayoutDashboard,
  type LucideIcon,
  Package,
  Search,
  Settings2,
  SquareKanban,
  Tags,
  UserRound,
  Users,
  Warehouse,
} from "lucide-react";

import type { StaticAppPathname } from "@/i18n/routing";
import type { UserRole } from "@/lib/api/types";

type SidebarLinkKey =
  | "appointments"
  | "orders"
  | "vehicles"
  | "findWorkshop"
  | "account"
  | "dashboard"
  | "calendar"
  | "workshopOrders"
  | "inventory"
  | "invoices"
  | "workshop"
  | "bays"
  | "services"
  | "team"
  | "adminWorkshops"
  | "users";

type SidebarHeading = "workshop" | "settings" | "personal" | "admin" | "account";

type DetailKey = "order" | "serviceBook" | "booking";

export type SidebarLink = {
  key: SidebarLinkKey;
  href: StaticAppPathname;
  icon: LucideIcon;
};

export type SidebarSection = {
  heading: SidebarHeading | null;
  links: readonly SidebarLink[];
};

export type NavigationTrail = {
  heading: SidebarHeading | null;
  link: SidebarLink;
  detail: DetailKey | null;
};

const LINKS = {
  appointments: { key: "appointments", href: "/appointments", icon: CalendarDays },
  orders: { key: "orders", href: "/orders", icon: ClipboardList },
  vehicles: { key: "vehicles", href: "/vehicles", icon: Car },
  findWorkshop: { key: "findWorkshop", href: "/workshops", icon: Search },
  account: { key: "account", href: "/account", icon: UserRound },
  dashboard: { key: "dashboard", href: "/panel/dashboard", icon: LayoutDashboard },
  calendar: { key: "calendar", href: "/panel/calendar", icon: CalendarRange },
  workshopOrders: { key: "workshopOrders", href: "/panel/orders", icon: SquareKanban },
  inventory: { key: "inventory", href: "/panel/inventory", icon: Package },
  invoices: { key: "invoices", href: "/panel/invoices", icon: FileText },
  workshop: { key: "workshop", href: "/panel/workshop", icon: Settings2 },
  bays: { key: "bays", href: "/panel/bays", icon: Warehouse },
  services: { key: "services", href: "/panel/services", icon: Tags },
  team: { key: "team", href: "/panel/team", icon: Users },
  adminWorkshops: { key: "adminWorkshops", href: "/admin/workshops", icon: Building2 },
  users: { key: "users", href: "/admin/users", icon: Users },
} as const satisfies Record<SidebarLinkKey, SidebarLink>;

const PERSONAL_SECTION: SidebarSection = {
  heading: "personal",
  links: [LINKS.appointments, LINKS.vehicles, LINKS.account],
};

const WORKSHOP_SETTINGS_SECTION: SidebarSection = {
  heading: "settings",
  links: [LINKS.workshop, LINKS.bays, LINKS.services, LINKS.team],
};

const SECTIONS_BY_ROLE: Record<UserRole, readonly SidebarSection[]> = {
  CLIENT: [
    {
      heading: null,
      links: [LINKS.appointments, LINKS.orders, LINKS.vehicles, LINKS.findWorkshop],
    },
    { heading: "account", links: [LINKS.account] },
  ],
  MANAGER: [
    {
      heading: "workshop",
      links: [
        LINKS.dashboard,
        LINKS.calendar,
        LINKS.workshopOrders,
        LINKS.inventory,
        LINKS.invoices,
      ],
    },
    WORKSHOP_SETTINGS_SECTION,
    PERSONAL_SECTION,
  ],
  MECHANIC: [
    {
      heading: "workshop",
      links: [LINKS.calendar, LINKS.workshopOrders, LINKS.inventory, LINKS.invoices],
    },
    WORKSHOP_SETTINGS_SECTION,
    PERSONAL_SECTION,
  ],
  ADMIN: [{ heading: "admin", links: [LINKS.adminWorkshops, LINKS.users] }, PERSONAL_SECTION],
};

const DETAIL_PATTERNS: readonly { pattern: RegExp; detail: DetailKey }[] = [
  { pattern: /^\/(?:panel\/)?orders\/[^/]+$/, detail: "order" },
  { pattern: /^\/vehicles\/[^/]+\/service-book$/, detail: "serviceBook" },
  { pattern: /^\/workshops\/[^/]+\/booking$/, detail: "booking" },
];

export function sidebarSections(role: UserRole): readonly SidebarSection[] {
  return SECTIONS_BY_ROLE[role];
}

function matchesLink(pathname: string, link: SidebarLink): boolean {
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}

export function navigationTrail(
  sections: readonly SidebarSection[],
  pathname: string,
): NavigationTrail | null {
  let best: NavigationTrail | null = null;
  for (const section of sections) {
    for (const link of section.links) {
      if (
        matchesLink(pathname, link) &&
        (best === null || link.href.length > best.link.href.length)
      ) {
        best = { heading: section.heading, link, detail: null };
      }
    }
  }
  if (best === null) {
    return null;
  }
  const detail = DETAIL_PATTERNS.find((entry) => entry.pattern.test(pathname))?.detail ?? null;
  return { ...best, detail };
}
