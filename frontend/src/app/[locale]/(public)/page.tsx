import {
  ActivityIcon,
  BookOpenIcon,
  CalendarCheckIcon,
  CalendarDaysIcon,
  ChartColumnIcon,
  CheckIcon,
  ClockIcon,
  FileCheckIcon,
  type LucideIcon,
  MessageSquareIcon,
  PackageIcon,
  ReceiptTextIcon,
  SearchIcon,
  SquareKanbanIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { OrderStatus } from "@/lib/api/types";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

const HIGHLIGHTS = [
  { key: "booking", icon: ClockIcon },
  { key: "live", icon: ActivityIcon },
  { key: "estimate", icon: FileCheckIcon },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

const STEPS = [
  { key: "book", icon: CalendarCheckIcon },
  { key: "track", icon: ActivityIcon },
  { key: "approve", icon: FileCheckIcon },
  { key: "collect", icon: ReceiptTextIcon },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

const FEATURES = [
  { key: "calendar", icon: CalendarDaysIcon },
  { key: "board", icon: SquareKanbanIcon },
  { key: "estimates", icon: PackageIcon },
  { key: "invoices", icon: ReceiptTextIcon },
  { key: "history", icon: BookOpenIcon },
  { key: "dashboard", icon: ChartColumnIcon },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

const PREVIEW_STEPS: readonly OrderStatus[] = [
  "RECEIVED",
  "DIAGNOSIS",
  "WAITING_FOR_APPROVAL",
  "IN_PROGRESS",
  "READY",
];
const PREVIEW_CURRENT_STEP: OrderStatus = "IN_PROGRESS";
const PREVIEW_TOTAL = 1240;

async function OrderPreview() {
  const t = await getTranslations("home.preview");
  const tStatus = await getTranslations("orderStatus");
  const currentIndex = PREVIEW_STEPS.indexOf(PREVIEW_CURRENT_STEP);

  return (
    <figure aria-label={t("label")} className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-4 -z-10 rounded-3xl bg-linear-to-br from-chart-1/15 via-transparent to-chart-2/15 blur-2xl"
      />
      <div aria-hidden="true" className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="grid gap-0.5">
            <p className="font-semibold">{t("order")}</p>
            <p className="text-sm text-muted-foreground">{t("vehicle")}</p>
          </div>
          <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
            {tStatus(PREVIEW_CURRENT_STEP)}
          </span>
        </div>
        <ol className="grid gap-2.5">
          {PREVIEW_STEPS.map((step, index) => {
            const isDone = index < currentIndex;
            const isCurrent = index === currentIndex;
            return (
              <li key={step} className="flex items-center gap-3 text-sm">
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full border",
                    isDone ? "border-primary bg-primary text-primary-foreground" : null,
                    isCurrent ? "border-primary text-primary" : null,
                  )}
                >
                  {isDone ? <CheckIcon className="size-3.5" /> : null}
                  {isCurrent ? <span className="size-2 rounded-full bg-primary" /> : null}
                </span>
                <span className={isDone || isCurrent ? "font-medium" : "text-muted-foreground"}>
                  {tStatus(step)}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="flex items-center gap-2">
            <FileCheckIcon className="size-4 text-success" />
            {t("estimate")}
          </span>
          <span className="font-semibold">{formatCurrency(PREVIEW_TOTAL)}</span>
        </div>
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <MessageSquareIcon className="mt-0.5 size-4 shrink-0" />
          {t("message")}
        </p>
      </div>
    </figure>
  );
}

export default async function HomePage() {
  const t = await getTranslations("home");

  return (
    <div className="w-full">
      <section className="mx-auto grid w-full max-w-5xl items-center gap-12 px-4 py-16 md:grid-cols-[minmax(0,1fr)_22rem] md:py-24">
        <div className="grid gap-6">
          <p className="text-sm font-medium text-muted-foreground">{t("eyebrow")}</p>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {t("title")}
          </h1>
          <p className="text-lg text-pretty text-muted-foreground">{t("description")}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/workshops" className={buttonVariants({ size: "lg" })}>
              <SearchIcon aria-hidden="true" />
              {t("findWorkshop")}
            </Link>
            <Link href="/register" className={buttonVariants({ size: "lg", variant: "outline" })}>
              {t("register")}
            </Link>
          </div>
          <ul aria-label={t("highlightsLabel")} className="grid gap-2 text-sm sm:grid-cols-3">
            {HIGHLIGHTS.map(({ key, icon: Icon }) => (
              <li key={key} className="flex items-center gap-2 text-muted-foreground">
                <Icon aria-hidden="true" className="size-4 shrink-0 text-foreground" />
                {t(`highlights.${key}`)}
              </li>
            ))}
          </ul>
        </div>
        <OrderPreview />
      </section>

      <section aria-labelledby="how-it-works-title" className="border-t bg-muted/40">
        <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-16">
          <div className="grid max-w-2xl gap-2">
            <h2
              id="how-it-works-title"
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              {t("howItWorks.title")}
            </h2>
            <p className="text-pretty text-muted-foreground">{t("howItWorks.description")}</p>
          </div>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ key, icon: Icon }, index) => (
              <li key={key} className="grid content-start gap-3 rounded-xl border bg-card p-5">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-lg bg-muted">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="text-sm font-medium text-muted-foreground">
                    {t("howItWorks.stepNumber", { number: index + 1 })}
                  </span>
                </div>
                <h3 className="font-semibold">{t(`howItWorks.steps.${key}.title`)}</h3>
                <p className="text-sm text-pretty text-muted-foreground">
                  {t(`howItWorks.steps.${key}.description`)}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="for-workshops-title" className="border-t">
        <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-16">
          <div className="grid max-w-2xl gap-2">
            <h2
              id="for-workshops-title"
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              {t("workshops.title")}
            </h2>
            <p className="text-pretty text-muted-foreground">{t("workshops.description")}</p>
          </div>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ key, icon: Icon }) => (
              <li key={key} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <div className="grid gap-1">
                  <h3 className="font-semibold">{t(`workshops.features.${key}.title`)}</h3>
                  <p className="text-sm text-pretty text-muted-foreground">
                    {t(`workshops.features.${key}.description`)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="cta-title" className="border-t bg-primary text-primary-foreground">
        <div className="mx-auto grid w-full max-w-5xl justify-items-start gap-4 px-4 py-14">
          <h2
            id="cta-title"
            className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
          >
            {t("cta.title")}
          </h2>
          <p className="max-w-2xl text-pretty opacity-80">{t("cta.description")}</p>
          <Link href="/workshops" className={buttonVariants({ size: "lg", variant: "secondary" })}>
            <SearchIcon aria-hidden="true" />
            {t("findWorkshop")}
          </Link>
        </div>
      </section>
    </div>
  );
}
