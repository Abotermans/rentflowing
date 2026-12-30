import { createContext } from "react";

export const fieldStyle = [
  "flex min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm font-normal shadow-[var(--shadow-surface)]",
  "ring-offset-background transition-[border-color,box-shadow,background-color] duration-150",
  "placeholder:text-muted-foreground hover:border-muted-foreground/40",
  "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  "aria-[invalid=true]:border-destructive aria-[invalid=true]:focus:ring-destructive/30",
  "disabled:cursor-not-allowed disabled:bg-muted/50 disabled:opacity-70",
].join(" ");

export const singleLineFieldStyle = fieldStyle + " h-[var(--control-height)]";

export const FieldControl = createContext<{
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-required"?: boolean;
}>({});
