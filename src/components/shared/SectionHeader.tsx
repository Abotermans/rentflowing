import { useId, type ReactNode } from "react";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { CollapsibleTrigger } from "@/components/ui/collapsible";

// Keep the disclosure and the section's actions separate in the tab order.
export function SectionHeader({ title, titleClassName = "", children }: { title: ReactNode; titleClassName?: string; children?: ReactNode }) {
  const id = useId();
  return (
    <CardHeader className="relative flex-row items-center gap-2 space-y-0 py-3 [&_a]:relative [&_a]:z-10 [&_button:not(.section-toggle)]:relative [&_button:not(.section-toggle)]:z-10">
      <CardTitle id={id} className={`min-w-0 flex-1 break-words text-left text-base font-medium ${titleClassName}`}>{title}</CardTitle>
      <CollapsibleTrigger type="button" aria-labelledby={id} className="section-toggle absolute inset-0 rounded-lg hover:bg-foreground/[0.025] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" />
      {children}
    </CardHeader>
  );
}
