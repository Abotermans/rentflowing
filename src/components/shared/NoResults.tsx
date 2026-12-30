import { Search } from "lucide-react";
import { useSettings } from "@/context/SettingsContext";
import { EmptyState } from "./EmptyState";

export function NoResults({ onReset }: { onReset: () => void }) {
  const { t } = useSettings();
  return <EmptyState icon={Search} title={t("filter.noResults")} description={t("filter.noResultsDesc")}
    actionLabel={t("list.reset")} onAction={onReset} />;
}
