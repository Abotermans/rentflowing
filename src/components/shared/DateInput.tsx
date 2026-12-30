import { type ComponentProps, useContext, useEffect, useId, useRef, useState } from "react";
import { enGB, fr } from "date-fns/locale";
import { useSettings } from "@/context/SettingsContext";
import { FieldControl } from "./FieldControl";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatDate, parseDisplayDate } from "@/lib/formatters";

type DateInputProps = Omit<ComponentProps<"input">, "type" | "value" | "onChange"> & {
  value: string | null | undefined;
  onChange: (value: string) => void;
};

function isoToDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = parseDisplayDate(value);
  if (!parsed) return undefined;
  const [year, month, day] = parsed.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateToISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function DateInput({
  value,
  onChange,
  className,
  onBlur,
  onClick,
  onFocus,
  placeholder,
  disabled,
  min,
  max,
  ...props
}: DateInputProps) {
  const french = useSettings().locale === "fr";
  const control = useContext(FieldControl);
  const errorId = useId();
  const buttonLabel = french ? "Choisir une date" : "Choose date";
  const [displayValue, setDisplayValue] = useState(value ? formatDate(value) : "");
  const [invalid, setInvalid] = useState(false);
  const preserveDraft = useRef(false);
  const [open, setOpen] = useState(false);
  const selectedDate = isoToDate(value);
  const [month, setMonth] = useState<Date>(selectedDate ?? new Date());
  const minDate = typeof min === "string" ? isoToDate(min) : undefined;
  const maxDate = typeof max === "string" ? isoToDate(max) : undefined;

  const parse = (text: string) => {
    const iso = parseDisplayDate(text.replace(/^(\d{2})(\d{2})(\d{4})$/, "$1/$2/$3"));
    if (!iso || (minDate && iso < dateToISO(minDate)) || (maxDate && iso > dateToISO(maxDate))) return null;
    return iso;
  };

  useEffect(() => {
    // Keep an invalid edit visible when its previous ISO value is cleared.
    const keep = preserveDraft.current && !value;
    preserveDraft.current = false;
    if (keep) return;
    setDisplayValue(value ? formatDate(value) : "");
    setInvalid(false);
    const nextSelected = isoToDate(value);
    if (nextSelected) setMonth(nextSelected);
  }, [value]);

  return (
    <div className={cn("min-w-0 w-[9.5rem] max-w-full", className)}>
      <div className="relative">
        <Popover
          open={open}
          onOpenChange={(next) => {
            if (next) {
              const anchor = selectedDate ?? new Date();
              setMonth(
                minDate && anchor < minDate ? minDate : maxDate && anchor > maxDate ? maxDate : anchor,
              );
            }
            setOpen(next);
          }}
        >
          <PopoverAnchor asChild>
            <Input
              {...props}
              type="text"
              inputMode="numeric"
              placeholder={placeholder ?? (french ? "JJ/MM/AAAA" : "DD/MM/YYYY")}
              value={displayValue}
              disabled={disabled}
              min={min}
              max={max}
              aria-invalid={invalid || props["aria-invalid"] || control["aria-invalid"]}
              aria-describedby={
                invalid ? errorId : (props["aria-describedby"] ?? control["aria-describedby"])
              }
              className="pr-9 tabular-nums"
              onFocus={(event) => {
                onFocus?.(event);
              }}
              onClick={(event) => {
                onClick?.(event);
              }}
              onChange={(event) => {
                const nextDisplay = event.target.value;
                setDisplayValue(nextDisplay);
                if (!nextDisplay.trim()) {
                  setInvalid(false);
                  onChange("");
                  return;
                }
                const parsed = parse(nextDisplay);
                if (parsed) {
                  setInvalid(false);
                  onChange(parsed);
                  const parsedDate = isoToDate(parsed);
                  if (parsedDate) setMonth(parsedDate);
                } else {
                  setInvalid(false);
                }
              }}
              onBlur={(event) => {
                const parsed = parse(displayValue);
                if (displayValue.trim() && !parsed) {
                  setInvalid(true);
                  preserveDraft.current = !!value;
                  onChange("");
                } else {
                  setInvalid(false);
                  setDisplayValue(parsed ? formatDate(parsed) : "");
                }
                onBlur?.(event);
              }}
            />
          </PopoverAnchor>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={props["aria-label"] ? buttonLabel + ": " + props["aria-label"] : buttonLabel}
              title={buttonLabel}
              disabled={disabled}
              className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <CalendarIcon className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            collisionPadding={8}
            className="w-auto max-h-[var(--radix-popover-content-available-height)] overflow-auto p-0"
          >
            <Calendar
              mode="single"
              locale={french ? fr : enGB}
              weekStartsOn={1}
              labels={{
                labelPrevious: () => (french ? "Mois précédent" : "Previous month"),
                labelNext: () => (french ? "Mois suivant" : "Next month"),
              }}
              selected={selectedDate}
              month={month}
              onMonthChange={setMonth}
              disabled={[...(minDate ? [{ before: minDate }] : []), ...(maxDate ? [{ after: maxDate }] : [])]}
              onSelect={(date) => {
                if (!date) return;
                const isoDate = dateToISO(date);
                setDisplayValue(formatDate(isoDate));
                setInvalid(false);
                setMonth(date);
                onChange(isoDate);
                setOpen(false);
              }}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      </div>
      {invalid && (
        <p role="alert" id={errorId} className="mt-1 text-xs text-destructive">
          {french ? "Date invalide (JJ/MM/AAAA)" : "Invalid date (DD/MM/YYYY)"}
        </p>
      )}
    </div>
  );
}
