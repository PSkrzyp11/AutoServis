import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { ClientOrderDetailView } from "@/features/orders/components/client-order-detail";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("clientOrders");
  return { title: t("details") };
}

export default function ClientOrderPage() {
  return (
    <Suspense>
      <ClientOrderDetailView />
    </Suspense>
  );
}
