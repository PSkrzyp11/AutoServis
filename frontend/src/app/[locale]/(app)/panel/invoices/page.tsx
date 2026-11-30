import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { InvoiceListSection } from "@/features/invoices/components/invoice-list-section";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("panel");
  return { title: `${t("tabs.invoices")} | ${t("title")}` };
}

export default function PanelInvoicesPage() {
  return <InvoiceListSection />;
}
