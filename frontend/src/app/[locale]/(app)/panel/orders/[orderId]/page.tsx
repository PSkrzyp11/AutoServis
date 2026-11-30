import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { StaffOrderDetailView } from "@/features/orders/components/staff-order-detail";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("panel");
  return { title: `${t("tabs.orders")} | ${t("title")}` };
}

export default function PanelOrderPage() {
  return (
    <Suspense>
      <StaffOrderDetailView />
    </Suspense>
  );
}
