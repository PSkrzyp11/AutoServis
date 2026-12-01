"use client";

import { ArrowLeftIcon, DownloadIcon, PlusIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import {
  useAddServiceEntry,
  useDeleteServiceEntry,
  useDownloadServiceBookPdf,
  useServiceBook,
  useSetMaintenanceReminders,
} from "@/features/service-book/api";
import { MaintenancePlanList } from "@/features/service-book/components/maintenance-plan-list";
import { ServiceEntryForm } from "@/features/service-book/components/service-entry-form";
import { ServiceHistoryList } from "@/features/service-book/components/service-history-list";
import { needsAttention } from "@/features/service-book/maintenance-plan";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { ServiceBook } from "@/lib/api/types";
import { todayKey } from "@/lib/day-keys";
import { formatNumber } from "@/lib/format";

type Notice = "entrySaved" | "entryDeleted" | "remindersSaved" | null;

function RemindersToggle({ book }: { book: ServiceBook }) {
  const t = useTranslations("serviceBook");
  const errorMessage = useApiErrorMessage();
  const setReminders = useSetMaintenanceReminders(book.vehicle.id);
  const hintId = "service-book-reminders-hint";

  return (
    <div className="grid gap-1 text-sm">
      <label className="flex items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={book.reminders_enabled}
          disabled={setReminders.isPending}
          aria-describedby={hintId}
          onChange={(event) => setReminders.mutate(event.target.checked)}
        />
        {t("remindersLabel")}
      </label>
      <p id={hintId} className="text-muted-foreground">
        {t("remindersHint")}
      </p>
      {setReminders.isError ? (
        <StatusMessage tone="error" message={errorMessage(setReminders.error)} />
      ) : null}
      {setReminders.isSuccess ? (
        <StatusMessage tone="success" message={t("remindersSaved")} />
      ) : null}
    </div>
  );
}

export function ServiceBookContent({ book }: { book: ServiceBook }) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const [today] = useState(() => todayKey());
  const [isAdding, setIsAdding] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const vehicleId = book.vehicle.id;
  const addEntry = useAddServiceEntry(vehicleId);
  const deleteEntry = useDeleteServiceEntry(vehicleId);
  const downloadPdf = useDownloadServiceBookPdf(vehicleId);
  const { vehicle } = book;
  const attentionCount = book.plan.filter(needsAttention).length;
  const vehicleLine = `${vehicle.make} ${vehicle.model} (${vehicle.production_year}) · ${vehicle.plate_number}`;
  const mileageLine =
    vehicle.mileage_km === null
      ? t("serviceBook.mileageUnknown")
      : t("serviceBook.mileage", { mileage: formatNumber(vehicle.mileage_km) });

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t("serviceBook.title")}
        description={`${vehicleLine}. ${mileageLine}`}
        actions={
          <Button
            variant="outline"
            disabled={downloadPdf.isPending}
            onClick={() => downloadPdf.mutate(t("serviceBook.pdfFileName"))}
          >
            <DownloadIcon aria-hidden="true" />
            {downloadPdf.isPending ? t("serviceBook.downloadingPdf") : t("serviceBook.downloadPdf")}
          </Button>
        }
      />
      {downloadPdf.isError ? (
        <StatusMessage tone="error" message={errorMessage(downloadPdf.error)} />
      ) : null}
      {attentionCount > 0 ? (
        <StatusMessage
          tone="info"
          message={t("serviceBook.attention", { count: attentionCount })}
        />
      ) : null}

      <SectionCard
        title={t("serviceBook.planTitle")}
        description={t("serviceBook.planDescription")}
      >
        <MaintenancePlanList plan={book.plan} today={today} currentMileageKm={vehicle.mileage_km} />
        <RemindersToggle book={book} />
      </SectionCard>

      <SectionCard title={t("serviceBook.historyTitle")}>
        {notice ? <StatusMessage tone="success" message={t(`serviceBook.${notice}`)} /> : null}
        {deleteEntry.isError ? (
          <StatusMessage tone="error" message={errorMessage(deleteEntry.error)} />
        ) : null}
        {isAdding ? (
          <div className="grid gap-2 rounded-lg border p-4">
            <h3 className="font-medium">{t("serviceBook.addEntryTitle")}</h3>
            <p className="text-sm text-muted-foreground">{t("serviceBook.addEntryDescription")}</p>
            <ServiceEntryForm
              today={today}
              isPending={addEntry.isPending}
              error={addEntry.error}
              onCancel={() => setIsAdding(false)}
              onSubmit={(payload) =>
                addEntry.mutate(payload, {
                  onSuccess: () => {
                    setIsAdding(false);
                    setNotice("entrySaved");
                  },
                })
              }
            />
          </div>
        ) : (
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              setNotice(null);
              addEntry.reset();
              setIsAdding(true);
            }}
          >
            <PlusIcon aria-hidden="true" />
            {t("serviceBook.addEntry")}
          </Button>
        )}
        <ServiceHistoryList
          history={book.history}
          deletingEntryId={deleteEntry.isPending ? (deleteEntry.variables ?? null) : null}
          onDeleteEntry={(entryId) =>
            deleteEntry.mutate(entryId, { onSuccess: () => setNotice("entryDeleted") })
          }
        />
      </SectionCard>
    </div>
  );
}

export function ServiceBookView() {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { vehicleId } = useParams<{ vehicleId: string }>();
  const book = useServiceBook(vehicleId);

  return (
    <div className="grid gap-6">
      <Link
        href="/vehicles"
        className="inline-flex items-center gap-1 justify-self-start text-sm underline-offset-4 hover:underline"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        {t("serviceBook.back")}
      </Link>
      {book.isError ? <StatusMessage tone="error" message={errorMessage(book.error)} /> : null}
      {book.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : null}
      {book.data ? <ServiceBookContent book={book.data} /> : null}
    </div>
  );
}
