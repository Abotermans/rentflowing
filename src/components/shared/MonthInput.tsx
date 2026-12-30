import { useState } from "react";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { useSettings } from "@/context/SettingsContext";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface Props {
  label: string;
  value: string;
  onChange: (month: string) => void;
}

export function MonthInput({ label, value, onChange }: Props) {
  const french = useSettings().locale === "fr";
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const locale = french ? "fr-BE" : "en-GB";
  const selected = new Date(value + "-15T12:00:00");
  const formatter = new Intl.DateTimeFormat(locale, { month: "short" });

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(selected.getFullYear());
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={label}
          className="min-w-0 gap-3 px-2 font-normal"
        >
          {selected.toLocaleDateString(locale, { month: "long", year: "numeric" })}
          <CalendarIcon className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={8}
        className="max-h-[var(--radix-popover-content-available-height)] overflow-auto p-3"
      >
        <div className="mb-2 flex items-center justify-between">
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={year <= 1000}
            aria-label={french ? "Année précédente" : "Previous year"}
            onClick={() => setYear(year - 1)}
          >
            <ChevronLeft />
          </Button>
          <span aria-live="polite" className="text-sm font-medium">
            {year}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={year >= 9999}
            aria-label={french ? "Année suivante" : "Next year"}
            onClick={() => setYear(year + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, i) => {
            const month = year + "-" + String(i + 1).padStart(2, "0");
            return (
              <Button
                key={month}
                type="button"
                size="sm"
                aria-pressed={month === value}
                variant={month === value ? "default" : "ghost"}
                onClick={() => {
                  onChange(month);
                  setOpen(false);
                }}
              >
                {formatter.format(new Date(year, i, 15))}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
