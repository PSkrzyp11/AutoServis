import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { DashboardView } from "@/features/dashboard/components/dashboard-view";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("panel");
  return { title: `${t("tabs.dashboard")} | ${t("title")}` };
}

export default function PanelDashboardPage() {
  return (
    <Suspense>
      <DashboardView />
    </Suspense>
  );
}
