import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { ServiceBookView } from "@/features/service-book/components/service-book-view";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("serviceBook");
  return { title: t("title") };
}

export default function ServiceBookPage() {
  return (
    <Suspense>
      <ServiceBookView />
    </Suspense>
  );
}
