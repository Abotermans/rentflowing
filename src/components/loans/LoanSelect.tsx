import { useId, type ReactNode } from "react";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";

interface Props {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  inline?: boolean;
}

export function LoanSelect({ label, value, onValueChange, children, inline }: Props) {
  const id = useId();
  return (
    <div className={inline ? "flex flex-wrap items-center gap-3" : "min-w-0 space-y-1.5"}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger id={id} className="h-9 w-fit max-w-full gap-3 font-normal">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  );
}
