import * as React from "react";
import { FieldControl, fieldStyle } from "@/components/shared/FieldControl";

import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => {
  return (
    <textarea
      {...React.useContext(FieldControl)}
      className={cn(
        fieldStyle, "min-h-[80px] w-full resize-y",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
