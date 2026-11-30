import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { OrderBoardSection } from "@/features/orders/components/order-board-section";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("panel");
  return { title: `${t("tabs.orders")} | ${t("title")}` };
}

export default function PanelOrdersPage() {
  return <OrderBoardSection />;
}
