import * as React from "react";
import { DialogContent, DialogHeader } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const dialogWidths = {
  standard: "max-w-lg",
  large: "max-w-3xl",
  wide: "max-w-[1080px]",
};

export function FormDialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-form-dialog-footer
      className={cn(className, "mt-0 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6 sm:justify-end sm:space-x-0 [&_button]:min-h-[var(--control-height)] [&_button]:min-w-0 sm:[&_button]:min-w-24 [&_button]:h-auto [&_button]:whitespace-normal [&>div]:flex-wrap")}
      onClickCapture={event => {
        const dialog = event.currentTarget.closest('[role="dialog"]');
        // Wait for validation to render, including a possible return to a previous wizard step.
        requestAnimationFrame(() => {
          if (!dialog?.isConnected || dialog.getAttribute("data-state") === "closed") return;
          const invalid = dialog.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)');
          invalid?.focus({ preventScroll: true });
          invalid?.scrollIntoView?.({ block: "center" });
        });
      }}
      {...props}
    />
  );
}

export const FormDialogContent = React.forwardRef<
  React.ElementRef<typeof DialogContent>,
  React.ComponentPropsWithoutRef<typeof DialogContent> & { size?: keyof typeof dialogWidths }
>(({ children, className, size = "standard", ...props }, ref) => {
  const elements = React.Children.toArray(children);
  const header = elements.filter(child => React.isValidElement(child) && child.type === DialogHeader);
  const footer = elements.filter(child => React.isValidElement(child) && child.type === FormDialogFooter);
  const body = elements.filter(child => !header.includes(child) && !footer.includes(child));

  return (
    <DialogContent
      ref={ref}
      className={cn("w-[calc(100vw_-_2rem)]", dialogWidths[size], className, "flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 rounded-lg")}
      {...props}
    >
      <div className="shrink-0 border-b pl-4 sm:pl-6 py-3 pr-12 [&>div]:text-left [&_h2]:break-words [&_h2]:text-lg [&_h2]:leading-6">{header}</div>
      <div data-form-body className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4 sm:px-6 sm:py-5 [&>*]:min-w-0 [&>*]:!mt-0 [&>*]:shrink-0 [&>.space-y-3]:space-y-4 [&>fieldset]:gap-4">{body}</div>
      {footer}
    </DialogContent>
  );
});
FormDialogContent.displayName = "FormDialogContent";
