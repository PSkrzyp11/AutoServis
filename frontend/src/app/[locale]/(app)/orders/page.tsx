import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { MyOrdersView } from "@/features/orders/components/my-orders-view";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("clientOrders");
  return { title: t("title") };
}

export default function MyOrdersPage() {
  return <MyOrdersView />;
}
