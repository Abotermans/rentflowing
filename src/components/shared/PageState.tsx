import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiText } from "@/i18n/UiText";

export function LoadingState({ label }: { label?: string }) {
  const t = useUiText();
  return (
    <div role="status" className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
      {label ?? t("common.loading")}
    </div>
  );
}

export function LoadError({ title, detail, retry }: { title: string; detail?: string | null; retry: () => void }) {
  const t = useUiText();
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-12 text-center">
      <AlertCircle className="size-6 text-destructive" aria-hidden />
      <p className="font-medium">{title}</p>
      {detail && <p className="max-w-full break-words text-sm text-muted-foreground">{detail}</p>}
      <Button type="button" onClick={retry}>{t("common.retry")}</Button>
    </div>
  );
}
