const FULL_WIDTH_PERCENT = 100;

export type BarListItem = {
  key: string;
  label: string;
  value: number;
  valueText: string;
  detail?: string;
};

export function BarList({ items, label }: { items: readonly BarListItem[]; label: string }) {
  const largest = Math.max(0, ...items.map((item) => item.value));
  return (
    <ul className="grid gap-3" aria-label={label}>
      {items.map((item) => {
        const width = largest === 0 ? 0 : (item.value / largest) * FULL_WIDTH_PERCENT;
        return (
          <li key={item.key} className="grid gap-1 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">{item.label}</span>
              <span className="shrink-0 font-medium tabular-nums">{item.valueText}</span>
            </div>
            <div className="h-2" aria-hidden="true">
              {width > 0 ? (
                <div className="h-2 rounded-r-[4px] bg-chart-1" style={{ width: `${width}%` }} />
              ) : null}
            </div>
            {item.detail ? <p className="text-xs text-muted-foreground">{item.detail}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
