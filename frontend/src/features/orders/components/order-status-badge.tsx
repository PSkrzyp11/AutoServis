import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/lib/api/types";

const STATUS_BADGE_VARIANTS = {
  RECEIVED: "outline",
  DIAGNOSIS: "secondary",
  WAITING_FOR_APPROVAL: "default",
  WAITING_FOR_PARTS: "secondary",
  IN_PROGRESS: "secondary",
  READY: "default",
  COMPLETED: "outline",
  CANCELLED: "destructive",
} as const satisfies Record<OrderStatus, "default" | "secondary" | "outline" | "destructive">;

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations("orderStatus");
  return <Badge variant={STATUS_BADGE_VARIANTS[status]}>{t(status)}</Badge>;
}
