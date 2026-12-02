"use client";

import { LogOutIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useLogout } from "@/features/auth/api";
import { useRouter } from "@/i18n/navigation";

type LogoutButtonProps = {
  className?: string;
  iconOnly?: boolean;
};

export function LogoutButton({ className, iconOnly = false }: LogoutButtonProps) {
  const t = useTranslations("navigation");
  const router = useRouter();
  const logout = useLogout();

  return (
    <Button
      variant="ghost"
      className={className}
      title={iconOnly ? t("logout") : undefined}
      disabled={logout.isPending}
      onClick={() => logout.mutate(undefined, { onSettled: () => router.replace("/login") })}
    >
      <LogOutIcon aria-hidden="true" />
      <span className={iconOnly ? "sr-only" : undefined}>{t("logout")}</span>
    </Button>
  );
}
