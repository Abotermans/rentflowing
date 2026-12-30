import { useRef } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSettings } from "@/context/SettingsContext";

interface Props {
  title: string;
  description?: string;
  search: string;
  onSearch: (value: string) => void;
  placeholder?: string;
  action: string;
  onAdd?: () => void;
}

export function ListHeader({ title, description, search, onSearch, placeholder, action, onAdd }: Props) {
  const { t } = useSettings();
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onSearch("");
    input.current?.focus();
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3">
      <div className="mr-auto min-w-0">
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      <div className="relative order-last min-w-0 w-full sm:order-none sm:w-64">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input ref={input} value={search} onChange={event => onSearch(event.target.value)}
          aria-label={t("action.search") + ": " + title} placeholder={placeholder ?? t("action.search")}
          onKeyDown={event => { if (event.key === "Escape" && search) { event.stopPropagation(); clear(); } }}
          className="pl-9 pr-9" />
        {search && (
          <button type="button" aria-label={t("filter.clear") + ": " + t("action.search")}
            title={t("filter.clear")} onClick={clear}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {onAdd && <Button onClick={onAdd} size="sm" className="h-auto min-h-[var(--control-height)] whitespace-normal">
        <Plus className="h-4 w-4" />{action}
      </Button>}
    </div>
  );
}
