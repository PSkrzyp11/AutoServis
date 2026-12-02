import { describe, expect, it } from "vitest";

import { navigationTrail, sidebarSections } from "@/components/app-shell/navigation";

describe("navigationTrail", () => {
  it("picks the most specific staff link and its section", () => {
    const trail = navigationTrail(sidebarSections("MANAGER"), "/panel/inventory");

    expect(trail?.heading).toBe("workshop");
    expect(trail?.link.key).toBe("inventory");
    expect(trail?.detail).toBeNull();
  });

  it("adds the detail step for an order page", () => {
    const staffTrail = navigationTrail(sidebarSections("MECHANIC"), "/panel/orders/abc");
    const clientTrail = navigationTrail(sidebarSections("CLIENT"), "/orders/abc");

    expect(staffTrail?.link.key).toBe("workshopOrders");
    expect(staffTrail?.detail).toBe("order");
    expect(clientTrail?.link.key).toBe("orders");
    expect(clientTrail?.detail).toBe("order");
  });

  it("recognises the service book and booking pages of a client", () => {
    const sections = sidebarSections("CLIENT");

    expect(navigationTrail(sections, "/vehicles/abc/service-book")?.detail).toBe("serviceBook");
    expect(navigationTrail(sections, "/workshops/warsztat/booking")?.link.key).toBe("findWorkshop");
  });

  it("returns nothing for pages outside the role menu", () => {
    expect(navigationTrail(sidebarSections("CLIENT"), "/panel/inventory")).toBeNull();
    expect(sidebarSections("MECHANIC").flatMap((section) => section.links)).not.toContainEqual(
      expect.objectContaining({ key: "dashboard" }),
    );
  });
});
