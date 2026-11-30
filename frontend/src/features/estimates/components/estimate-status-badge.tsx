import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import type { EstimateStatus } from "@/lib/api/types";

const STATUS_VARIANTS = {
  DRAFT: "outline",
  SENT: "default",
  ACCEPTED: "secondary",
  REJECTED: "destructive",
} as const satisfies Record<EstimateStatus, "outline" | "default" | "secondary" | "destructive">;

export function EstimateStatusBadge({ status }: { status: EstimateStatus }) {
  const t = useTranslations("estimates.status");
  return <Badge variant={STATUS_VARIANTS[status]}>{t(status)}</Badge>;
}

export function ClientEstimateStatusBadge({ status }: { status: EstimateStatus }) {
  const t = useTranslations("estimates.clientStatus");
  return <Badge variant={STATUS_VARIANTS[status]}>{t(status)}</Badge>;
}
