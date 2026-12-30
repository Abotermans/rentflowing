import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LoanSection } from "./LoanSection";
import { useEffect, useRef, useState } from "react";
import { Download, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useSettings } from "@/context/SettingsContext";
import { categories, loanFile, readKey, type Category } from "@/lib/loans/files";
import { formatDate } from "@/lib/formatters";
import type { Loan } from "@/lib/loans/ledger";

type Item = { name: string; created_at: string };

export function LoanDocuments({ loan, writable }: { loan: Loan; writable: boolean }) {
  const fr = useSettings().locale === "fr";
  const prefix = loan.portfolio_id + "/" + loan.id;
  const input = useRef<HTMLInputElement>(null);
  const [open, expand] = useState(false);
  const [version, refresh] = useState(0);
  const [items, setItems] = useState<Item[]>();
  const [type, choose] = useState<Category>("contract");
  const [busy, working] = useState(false);
  const [selected, remove] = useState<string>();
  const [failed, fail] = useState(false);
  const [invalid, warn] = useState(false);
  const labels = fr
    ? {
        contract: "Contrat",
        schedule: "Échéancier",
        statement: "Relevé",
        insurance: "Assurance",
        other: "Autre",
      }
    : {
        contract: "Agreement",
        schedule: "Schedule",
        statement: "Statement",
        insurance: "Insurance",
        other: "Other",
      };
  const retry = fr ? "Réessayer" : "Retry";
  const error = fr
    ? "Opération impossible. Vérifiez la connexion et les droits d’accès."
    : "Could not complete the request. Check your connection and permissions.";
  const attach = fr ? "Joindre un fichier" : "Attach file";
  const del = fr ? "Supprimer" : "Delete";
  const download = fr ? "Télécharger" : "Download";
  useEffect(() => {
    if (!open) return;
    let stale = false;
    async function load() {
      setItems(undefined);
      fail(false);
      const rows: Item[] = [];
      while (!stale) {
        const { data, error } = await supabase.storage
          .from("loan-documents")
          .list(prefix, { limit: 100, offset: rows.length, sortBy: { column: "name", order: "asc" } });
        if (error || !data) throw Error();
        rows.push(...data);
        if (data.length < 100) break;
      }
      if (!stale)
        setItems(rows.filter((r) => r.created_at).sort((a, b) => b.created_at.localeCompare(a.created_at)));
    }
    void load().catch(() => {
      if (!stale) fail(true);
    });
    return () => {
      stale = true;
    };
  }, [prefix, open, version]);
  async function perform(task: () => Promise<void>) {
    working(true);
    fail(false);
    warn(false);
    try {
      await task();
    } catch {
      fail(true);
    } finally {
      working(false);
    }
  }
  function upload(file: File) {
    void perform(async () => {
      let info;
      try {
        info = loanFile(file, type);
      } catch {
        warn(true);
        return;
      }
      const { error } = await supabase.storage
        .from("loan-documents")
        .upload(prefix + "/" + info.key, file, { contentType: info.type, upsert: false });
      if (error) throw error;
      refresh((v) => v + 1);
    });
  }
  function save(key: string) {
    void perform(async () => {
      const { data, error } = await supabase.storage.from("loan-documents").download(prefix + "/" + key);
      if (error || !data) throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(data);
      a.download = readKey(key).filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    });
  }
  function confirm() {
    if (!selected) return;
    void perform(async () => {
      const { data, error } = await supabase.storage.from("loan-documents").remove([prefix + "/" + selected]);
      if (error || !data?.length) throw Error();
      remove(undefined);
      refresh((v) => v + 1);
    });
  }
  return (
    <LoanSection onOpenChange={expand} title={"Documents" + (items ? " (" + items.length + ")" : "")}>
      {writable && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Select value={type} onValueChange={(value) => choose(value as Category)}>
            <SelectTrigger aria-label={fr ? "Type de document" : "Document type"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {labels[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <input
            ref={input}
            hidden
            type="file"
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload(file);
            }}
          />
          <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            <Paperclip />
            {attach}
          </Button>
          <span className="text-xs text-muted-foreground">
            PDF, Word, JPG, PNG · 20 {fr ? "Mo" : "MB"} max.
          </span>
        </div>
      )}
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          {fr
            ? "Format, taille ou fichier vide : vérifiez votre document."
            : "Check the file type and size. Empty files are not allowed."}
        </p>
      )}
      {failed && !selected && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <Button variant="link" onClick={() => refresh((v) => v + 1)}>
            {retry}
          </Button>
        </p>
      )}
      {!failed && !items && <p role="status">{fr ? "Chargement…" : "Loading…"}</p>}
      {items?.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">{fr ? "Aucun document" : "No documents"}</p>
      )}
      {items?.map((item) => {
        const { category, filename } = readKey(item.name);
        return (
          <div key={item.name} className="flex items-center gap-1 mt-2 border-t pt-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="break-all">{filename}</p>
              <p className="text-xs text-muted-foreground">
                {labels[category]} · {formatDate(item.created_at.slice(0, 10))}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              title={download}
              aria-label={download + " " + filename}
              disabled={busy}
              onClick={() => save(item.name)}
            >
              <Download />
            </Button>
            {writable && (
              <Button
                size="icon"
                variant="ghost"
                title={del}
                className="text-destructive"
                aria-label={del + " " + filename}
                disabled={busy}
                onClick={() => {
                  fail(false);
                  remove(item.name);
                }}
              >
                <Trash2 />
              </Button>
            )}
          </div>
        );
      })}
      <AlertDialog
        open={!!selected}
        onOpenChange={(v) => {
          if (!v && !busy) remove(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>
            {fr ? "Supprimer définitivement ce fichier ?" : "Permanently delete this file?"}
          </AlertDialogTitle>
          <AlertDialogDescription className="break-all">
            {selected && readKey(selected).filename}
          </AlertDialogDescription>
          {failed && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{fr ? "Annuler" : "Cancel"}</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={confirm}>
              {del}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </LoanSection>
  );
}
