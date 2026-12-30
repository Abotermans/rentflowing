import { useId } from "react";
import { AlertTriangle } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { useSettings } from "@/context/SettingsContext";
import type { TranslationKey } from "@/i18n/translations";
import type { ValidationResult } from "@/lib/integrity/types";

type Target = "general" | "effectiveDate" | "signedDate" | "formula" | "indexation"
  | "indexationBaseIndex" | "indexationCurrentIndex" | "indexationCapPercent"
  | "units" | `unit:${string}`;

const destinations: Record<string, Target> = {
  AMD_NO_EFFECTIVE_DATE: "effectiveDate",
  AMD_BEFORE_ACTIVE: "effectiveDate",
  AMD_PREDECESSOR: "effectiveDate",
  AMD_BUNDLED_CHARGES: "units",
  AMD_INVALID_EFFECTIVE_DATE: "effectiveDate",
  AMD_EFFECTIVE_IN_PAST: "effectiveDate",
  AMD_UNPAID_OVERLAP: "effectiveDate",
  AMD_ALLOCATED_FUTURE_RECEIVABLES: "effectiveDate",
  AMD_WILL_END_PREVIOUS: "effectiveDate",
  AMD_SIGNED_AFTER_EFFECTIVE: "signedDate",
  AMD_INVALID_SIGNED_DATE: "signedDate",
  AMD_INVALID_RENT_FORMULA: "formula",
  AMD_FORMULA_CROSSES_BILLED_CYCLE: "formula",
  AMD_INVALID_INDEXATION: "indexation",
  AMD_NO_UNITS_LEFT: "units",
  AMD_NO_PRIMARY_LEFT: "units",
  AMD_UNIT_REFERENCE_MISSING: "units",
  AMD_INVALID_RENT: "units",
  AMD_INVALID_CHARGES: "units",
  AMD_INVALID_LEASE_END_DATE: "units",
  AMD_END_BEFORE_START: "units",
  AMD_END_BEFORE_EFFECTIVE: "units",
};

type Message = { text: string; error: boolean };

export function useAmendmentFeedback(validation: ValidationResult | null, unitIds: Set<string>, coverageGap: boolean, missingRents: string[]) {
  const { t } = useSettings();
  const id = useId();
  const invalidDates = new Set<string>();
  const groups = new Map<Target, Message[]>();
  function add(target: Target, text: string, error: boolean) {
    const group = groups.get(target) ?? [];
    if (!group.some(item => item.text === text && item.error === error)) group.push({ text, error });
    groups.set(target, group);
  }

  for (const issue of [...(validation?.blockers ?? []), ...(validation?.warnings ?? [])]) {
    let target = destinations[issue.code] ?? "general";
    let key = `amendments.error.${issue.code}`;
    if ("unitId" in issue && issue.unitId) {
      // A stale draft may reference a unit that no longer has a visible row.
      if (issue.code.includes("END_") || issue.code === "AMD_UNIT_OVERLAP") invalidDates.add(issue.unitId);
      target = unitIds.has(issue.unitId) ? `unit:${issue.unitId}` : "units";
    } else if ("field" in issue && issue.field === "effectiveDate" && issue.code === "AMD_FORMULA_CROSSES_BILLED_CYCLE") {
      target = "effectiveDate";
      key = "amendments.error.formulaBoundary";
    } else if ("field" in issue && (issue.field === "indexationBaseIndex"
      || issue.field === "indexationCurrentIndex" || issue.field === "indexationCapPercent")) {
      target = issue.field;
      key = `amendments.error.${issue.field}`;
    }
    const translated = t(key as TranslationKey);
    add(target, translated && translated !== key ? translated : issue.message, !("severity" in issue));
  }
  for (const unitId of missingRents) add(`unit:${unitId}`, t("amendments.missingUnitRent"), true);
  if (coverageGap) add("effectiveDate", t("amendments.gapWarning"), false);

  function fieldProps(target: Target) {
    const items = groups.get(target);
    return {
      "aria-describedby": items ? `${id}-${target}` : undefined,
      "aria-invalid": items?.some(item => item.error) || undefined,
    };
  }

  function unitProps(unitId: string, field: "date" | "rent" | "charges", negative = false) {
    const target = `unit:${unitId}` as const;
    const invalid = field === "date" ? invalidDates.has(unitId)
      : negative || (field === "rent" && missingRents.includes(unitId));
    return {
      "aria-describedby": fieldProps(target)["aria-describedby"],
      "aria-invalid": invalid || undefined,
    };
  }

  function messages(target: Target) {
    const items = groups.get(target);
    if (!items) return null;
    return (
      <div id={`${id}-${target}`} aria-live="polite" className="mt-1 space-y-1">
        {items.map(({ text, error }) => (
          <p key={text} className={`flex items-start gap-1.5 text-xs leading-5 ${error ? "text-destructive" : "text-warning"}`}>
            <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{text}</span>
          </p>
        ))}
      </div>
    );
  }

  function unitRow(unitId: string, columns: number) {
    const content = messages(`unit:${unitId}`);
    return content && (
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={columns} className="pb-2 pt-0">{content}</TableCell>
      </TableRow>
    );
  }

  return { fieldProps, messages, unitProps, unitRow };
}
