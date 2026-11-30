import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import {
  type DueDistance,
  dueDistance,
  needsAttention,
  sortPlan,
} from "@/features/service-book/maintenance-plan";
import type { MaintenanceState, MaintenanceStatus } from "@/lib/api/types";
import type { DayKey } from "@/lib/day-keys";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATE_BADGE_VARIANTS = {
  OVERDUE: "destructive",
  DUE_SOON: "default",
  OK: "secondary",
  UNKNOWN: "outline",
} as const satisfies Record<MaintenanceState, "default" | "secondary" | "outline" | "destructive">;

const STATE_BORDER_CLASS_NAMES: Record<MaintenanceState, string> = {
  OVERDUE: "border-destructive/50",
  DUE_SOON: "border-primary/50",
  OK: "border-border",
  UNKNOWN: "border-dashed border-border",
};

export function MaintenanceStateBadge({ state }: { state: MaintenanceState }) {
  const t = useTranslations("maintenanceState");
  return <Badge variant={STATE_BADGE_VARIANTS[state]}>{t(state)}</Badge>;
}

function useDistanceText(): (distance: DueDistance) => string[] {
  const t = useTranslations("serviceBook");
  return ({ days, kilometres }) => {
    const parts: string[] = [];
    if (days !== null) {
      if (days === 0) {
        parts.push(t("dueToday"));
      } else {
        parts.push(days > 0 ? t("dueInDays", { days }) : t("overdueDays", { days: -days }));
      }
    }
    if (kilometres !== null) {
      parts.push(
        kilometres > 0
          ? t("kmLeft", { km: formatNumber(kilometres) })
          : t("kmOver", { km: formatNumber(-kilometres) }),
      );
    }
    return parts;
  };
}

function PlanItem({
  item,
  today,
  currentMileageKm,
}: {
  item: MaintenanceStatus;
  today: DayKey;
  currentMileageKm: number | null;
}) {
  const t = useTranslations();
  const distanceText = useDistanceText();
  const distance = distanceText(dueDistance(item, today, currentMileageKm));
  const interval =
    item.interval_km === null
      ? t("serviceBook.interval", { months: item.interval_months })
      : t("serviceBook.intervalWithKm", {
          months: item.interval_months,
          km: formatNumber(item.interval_km),
        });

  return (
    <li
      className={cn(
        "grid content-start gap-2 rounded-lg border p-3 text-sm",
        STATE_BORDER_CLASS_NAMES[item.state],
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-medium">{t(`maintenanceKindTitle.${item.kind}`)}</h3>
        <MaintenanceStateBadge state={item.state} />
      </div>
      <p className="text-muted-foreground">{interval}</p>
      {item.last_performed_on === null ? (
        <p className="text-muted-foreground">{t("serviceBook.neverDone")}</p>
      ) : (
        <>
          <p>
            {item.last_mileage_km === null
              ? t("serviceBook.lastDone", { date: formatDate(item.last_performed_on) })
              : t("serviceBook.lastDoneWithKm", {
                  date: formatDate(item.last_performed_on),
                  km: formatNumber(item.last_mileage_km),
                })}
          </p>
          {item.due_on ? (
            <p className={needsAttention(item) ? "font-medium" : undefined}>
              {item.due_mileage_km === null
                ? t("serviceBook.dueOn", { date: formatDate(item.due_on) })
                : t("serviceBook.dueOnWithKm", {
                    date: formatDate(item.due_on),
                    km: formatNumber(item.due_mileage_km),
                  })}
              {distance.length > 0 ? (
                <span className="block text-muted-foreground">{distance.join(", ")}</span>
              ) : null}
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}

export function MaintenancePlanList({
  plan,
  today,
  currentMileageKm,
}: {
  plan: readonly MaintenanceStatus[];
  today: DayKey;
  currentMileageKm: number | null;
}) {
  const t = useTranslations("serviceBook");
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={t("planLabel")}>
      {sortPlan(plan).map((item) => (
        <PlanItem key={item.kind} item={item} today={today} currentMileageKm={currentMileageKm} />
      ))}
    </ul>
  );
}
