import { useSettings } from "@/context/SettingsContext";
import { FormField } from "@/components/shared/FormField";
import { Textarea } from "@/components/ui/textarea";

export function ManualRows({
  value,
  update,
  error,
}: {
  value: string;
  update: (v: string) => void;
  error?: string;
}) {
  const fr = useSettings().locale === "fr";
  return (
    <FormField
      required
      htmlFor="manual-rows"
      label={fr ? "Échéancier de la banque" : "Bank schedule"}
      error={error}
    >
      <p className="text-xs text-muted-foreground">
        {fr
          ? "Une ligne par échéance, sans en-tête : date (AAAA-MM-JJ) ; capital ; intérêts ; assurance ; frais. Collez depuis un tableur ou séparez par des points-virgules."
          : "One line per instalment, no header: date (YYYY-MM-DD); principal; interest; insurance; fees. Paste spreadsheet cells or separate with semicolons."}
      </p>
      <Textarea
        id="manual-rows"
        className="font-mono"
        aria-invalid={!!error}
        rows={6}
        placeholder="2027-01-31;450;100;15;0"
        value={value}
        onChange={(e) => update(e.target.value)}
      />
    </FormField>
  );
}
