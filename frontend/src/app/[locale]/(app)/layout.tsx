import { getTranslations } from "next-intl/server";
import { type ReactNode, Suspense } from "react";

import { AppHeader } from "@/components/app-header";
import { LoadingState } from "@/components/loading-state";
import { AuthGuard } from "@/features/auth/components/auth-guard";
import { RealtimeConnection } from "@/features/realtime/components/realtime-connection";

async function AppShellLoading() {
  const t = await getTranslations("common");
  return <LoadingState label={t("loading")} className="p-6" />;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AppShellLoading />}>
      <AuthGuard>
        <RealtimeConnection />
        <AppHeader />
        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          {children}
        </main>
      </AuthGuard>
    </Suspense>
  );
}
