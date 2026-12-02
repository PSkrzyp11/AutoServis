import { getTranslations } from "next-intl/server";
import { type ReactNode, Suspense } from "react";

import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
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
        <div className="flex flex-1">
          <AppSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <AppHeader />
            <main
              id="main-content"
              className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 lg:max-w-none lg:px-8 lg:py-6"
            >
              {children}
            </main>
          </div>
        </div>
      </AuthGuard>
    </Suspense>
  );
}
