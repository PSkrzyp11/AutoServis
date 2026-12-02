"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

function Table({
  className,
  stacked = false,
  ...props
}: React.ComponentProps<"table"> & { stacked?: boolean }) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        role="table"
        data-stacked={stacked ? "" : undefined}
        className={cn(
          "group/table w-full caption-bottom text-sm",
          stacked && "max-lg:block",
          className,
        )}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      role="rowgroup"
      className={cn("[&_tr]:border-b", "group-data-[stacked]/table:max-lg:sr-only", className)}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      role="rowgroup"
      className={cn(
        "[&_tr:last-child]:border-0",
        "group-data-[stacked]/table:max-lg:block",
        className,
      )}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      role="rowgroup"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        "group-data-[stacked]/table:max-lg:block",
        className,
      )}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      role="row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        "group-data-[stacked]/table:max-lg:flex group-data-[stacked]/table:max-lg:flex-col group-data-[stacked]/table:max-lg:py-3",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      role={props.scope === "row" ? "rowheader" : "columnheader"}
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({
  className,
  label,
  ...props
}: React.ComponentProps<"td"> & { label?: string }) {
  return (
    <td
      data-slot="table-cell"
      role="cell"
      data-label={label}
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        "group-data-[stacked]/table:max-lg:px-0 group-data-[stacked]/table:max-lg:py-1 group-data-[stacked]/table:max-lg:whitespace-normal",
        label === undefined
          ? "group-data-[stacked]/table:max-lg:block"
          : "group-data-[stacked]/table:max-lg:flex group-data-[stacked]/table:max-lg:items-baseline group-data-[stacked]/table:max-lg:justify-between group-data-[stacked]/table:max-lg:gap-4 group-data-[stacked]/table:max-lg:text-right group-data-[stacked]/table:max-lg:before:shrink-0 group-data-[stacked]/table:max-lg:before:text-left group-data-[stacked]/table:max-lg:before:text-muted-foreground group-data-[stacked]/table:max-lg:before:content-[attr(data-label)]",
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
