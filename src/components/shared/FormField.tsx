import { useId, type ReactNode } from "react";
import { FieldControl } from "./FieldControl";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormFieldProps {
  label: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

export function FormField({ label, required = false, hint, error, htmlFor, children, className }: FormFieldProps) {
  const generated = useId();
  const id = htmlFor ?? generated;
  const hintId = hint && !error ? generated + "-hint" : undefined;
  const errorId = error ? generated + "-error" : undefined;
  return (
    <div className={cn("form-field", className)}>
      <Label htmlFor={id}>
        {label}
        {required && " *"}
      </Label>
      <FieldControl.Provider value={{ id, "aria-required": required || undefined, "aria-invalid": !!error || undefined, "aria-describedby": errorId ?? hintId }}>
        {children}
      </FieldControl.Provider>
      {hintId && <p id={hintId} className="field-hint">{hint}</p>}
      {error && <p id={errorId} role="alert" className="field-error">{error}</p>}
    </div>
  );
}
