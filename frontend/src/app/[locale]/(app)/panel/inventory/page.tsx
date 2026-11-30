import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { InventoryView } from "@/features/inventory/components/inventory-view";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("panel");
  return { title: `${t("tabs.inventory")} | ${t("title")}` };
}

export default function PanelInventoryPage() {
  return (
    <Suspense>
      <InventoryView />
    </Suspense>
  );
}
