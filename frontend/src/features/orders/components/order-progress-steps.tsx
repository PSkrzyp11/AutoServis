import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { currentProgressIndex, PROGRESS_STEPS } from "@/features/orders/order-progress";
import type { OrderStatus } from "@/lib/api/types";
import { cn } from "@/lib/utils";

export function OrderProgressSteps({ status }: { status: OrderStatus }) {
  const t = useTranslations();
  const currentIndex = currentProgressIndex(status);
  if (currentIndex === null) {
    return null;
  }

  return (
    <ol aria-label={t("clientOrders.progressLabel")} className="grid gap-2 sm:grid-cols-6">
      {PROGRESS_STEPS.map((step, index) => {
        const isDone = index < currentIndex || status === "COMPLETED";
        const isCurrent = index === currentIndex && status !== "COMPLETED";
        const label = isCurrent ? t(`orderStatus.${status}`) : t(`orderStatus.${step}`);
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-lg border p-2 text-xs sm:flex-col sm:items-start",
              isCurrent ? "border-primary bg-primary/10 font-medium" : "",
              isDone ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border text-[0.625rem]",
                isDone ? "border-primary bg-primary text-primary-foreground" : "",
                isCurrent ? "border-primary" : "",
              )}
            >
              {isDone ? <CheckIcon className="size-3" /> : index + 1}
            </span>
            <span>
              {label}
              {isDone ? <span className="sr-only"> {t("clientOrders.stepDone")}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
