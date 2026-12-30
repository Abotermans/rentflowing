import { useUiText } from "@/i18n/UiText";
import { FormField } from "@/components/shared/FormField";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Briefcase, Trash2, Mail, Copy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { singleRowMutationError } from "@/lib/repo/mutationAcknowledgement";
import type { Tables } from "@/integrations/supabase/types";
import { usePortfolio } from "@/context/PortfolioContext";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/formatters";
import { isValidEmail } from "@/lib/validation";
import { readCreatePortfolioUserError } from "@/lib/createPortfolioUserError";

type Role = "owner" | "admin" | "editor" | "viewer";
type MemberRow = Pick<Tables<"portfolio_members">, "id" | "user_id" | "role" | "joined_at"> & { email?: string | null };

export default function PortfolioSettings() {
  const t = useUiText();
  const { currentPortfolio, currentPortfolioId, refresh } = usePortfolio();
  const { user } = useAuth();
  const { toast } = useToast();

  const callerRole = currentPortfolio?.role as Role | undefined;
  const isOwner = callerRole === "owner";
  const canManage = isOwner || callerRole === "admin";

  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [locale, setLocale] = useState("en");
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loadedPortfolioId, setLoadedPortfolioId] = useState<string | null>(null);
  const [memberLoadError, setMemberLoadError] = useState(false);
  const memberLoadGeneration = useRef(0);
  const [invites, setInvites] = useState<Tables<"portfolio_invitations">[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("editor");
  const [busy, setBusy] = useState(false);

  // Existing-account membership form
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>("editor");
  const [addBusy, setAddBusy] = useState(false);
  const inviteEmailValid = inviteEmail.trim().length > 0 && isValidEmail(inviteEmail);
  const newEmailValid = newEmail.trim().length > 0 && isValidEmail(newEmail);
  const canAddMember = newEmailValid && !addBusy && !memberLoadError && !!currentPortfolioId && loadedPortfolioId === currentPortfolioId;
  const visibleMembers = loadedPortfolioId === currentPortfolioId ? members : [];
  const currentMemberLoadError = loadedPortfolioId === currentPortfolioId && memberLoadError;

  // Delete portfolio
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!currentPortfolio) return;
    setName(currentPortfolio.name);
    setCurrency(currentPortfolio.default_currency);
    setLocale(currentPortfolio.default_locale);
  }, [currentPortfolio]);

  const loadMembers = useCallback(async () => {
    if (!currentPortfolioId) return;
    const generation = ++memberLoadGeneration.current;
    setLoadedPortfolioId(null);
    setMembers([]);
    setInvites([]);
    setMemberLoadError(false);
    const { data, error } = canManage
      ? await supabase.rpc("list_portfolio_members_for_management", { _portfolio_id: currentPortfolioId })
      : await supabase
          .from("portfolio_members")
          .select("id, user_id, role, joined_at")
          .eq("portfolio_id", currentPortfolioId);
    if (generation !== memberLoadGeneration.current) return;
    setMemberLoadError(!!error);
    setMembers(data ?? []);
    setLoadedPortfolioId(currentPortfolioId);
    const { data: invs } = await supabase
      .from("portfolio_invitations")
      .select("*")
      .eq("portfolio_id", currentPortfolioId)
      .is("accepted_at", null)
      .order("created_at", { ascending: false });
    if (generation !== memberLoadGeneration.current) return;
    setInvites(invs ?? []);
  }, [canManage, currentPortfolioId]);

  useEffect(() => { void loadMembers(); }, [loadMembers]);

  if (!currentPortfolio) return <div className="text-sm text-muted-foreground">{t("portfolioPage.none")}</div>;

  const saveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase
      .from("portfolios")
      .update({ name, default_currency: currency, default_locale: locale })
      .eq("id", currentPortfolio.id)
      .select("id");
    setBusy(false);
    const failure = singleRowMutationError(error, data, t("portfolioPage.update"));
    if (failure) toast({ title: t("portfolioPage.saveError"), description: failure, variant: "destructive" });
    else { toast({ title: t("portfolioPage.updated") }); refresh(); }
  };

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !currentPortfolioId) return;
    if (!inviteEmailValid) {
      toast({ title: t("portfolioPage.invalidEmail"), description: t("portfolioPage.inviteEmail"), variant: "destructive" });
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.from("portfolio_invitations").insert({
      portfolio_id: currentPortfolioId,
      email: inviteEmail,
      role: inviteRole,
      invited_by: user.id,
    }).select("id");
    setBusy(false);
    const failure = singleRowMutationError(error, data, t("portfolioPage.createInvite"));
    if (failure) { toast({ title: t("portfolioPage.failed"), description: failure, variant: "destructive" }); return; }
    toast({ title: t("portfolioPage.created"), description: t("portfolioPage.share") });
    setInviteEmail("");
    loadMembers();
  };

  const revokeInvite = async (id: string) => {
    const { data, error } = await supabase.from("portfolio_invitations").delete().eq("id", id).select("id");
    const failure = singleRowMutationError(error, data, t("portfolioPage.revoke"));
    if (failure) { toast({ title: t("portfolioPage.failed"), description: failure, variant: "destructive" }); return; }
    loadMembers();
  };

  const removeMember = async (id: string, userId: string) => {
    if (userId === user?.id) { toast({ title: t("portfolioPage.leave"), variant: "destructive" }); return; }
    const { data, error } = await supabase.from("portfolio_members").delete().eq("id", id).select("id");
    const failure = singleRowMutationError(error, data, t("portfolioPage.remove"));
    if (failure) { toast({ title: t("portfolioPage.failed"), description: failure, variant: "destructive" }); return; }
    loadMembers();
  };

  const changeRole = async (id: string, role: Role) => {
    const { data, error } = await supabase.from("portfolio_members").update({ role }).eq("id", id).select("id");
    const failure = singleRowMutationError(error, data, t("portfolioPage.roleChange"));
    if (failure) { toast({ title: t("portfolioPage.failed"), description: failure, variant: "destructive" }); return; }
    loadMembers();
  };

  const addMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPortfolioId) return;
    if (!newEmailValid) {
      toast({ title: t("portfolioPage.invalidEmail"), description: t("portfolioPage.addEmail"), variant: "destructive" });
      return;
    }
    setAddBusy(true);
    const { data, error } = await supabase.functions.invoke("create-portfolio-user", {
      body: {
        portfolio_id: currentPortfolioId,
        email: newEmail,
        role: newRole,
      },
    });
    if (error) {
      const message = await readCreatePortfolioUserError(error);
      setAddBusy(false);
      toast({ title: t("portfolioPage.addError"), description: message, variant: "destructive" });
      return;
    }
    setAddBusy(false);
    const resp = data as { email?: string };
    toast({
      title: t("portfolioPage.added"),
      description: t("portfolioPage.accessGranted").replace("{email}", resp?.email ?? newEmail),
    });
    setNewEmail(""); setNewRole("editor");
    loadMembers();
  };

  const copyInviteLink = (token: string) => {
    const url = `${window.location.origin}/accept-invite/${token}`;
    navigator.clipboard.writeText(url);
    toast({ title: t("portfolioPage.copied") });
  };

  return (
    <div className="page-shell">
      <div className="flex items-center gap-3">
        <Briefcase className="h-6 w-6 text-muted-foreground" />
        <h1 className="page-title">{t("portfolioPage.title")}</h1>
      </div>
      <Separator />

      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">{t("portfolioPage.general")}</TabsTrigger>
          <TabsTrigger value="members">{t("portfolioPage.members")}</TabsTrigger>
          <TabsTrigger value="invitations">{t("portfolioPage.invitations")}</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="mt-4">
          <Card>
            <CardHeader><CardTitle>{t("portfolioPage.general")}</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={saveGeneral} className="space-y-4">
                <FormField htmlFor="pn" label={t("common.name")}><Input id="pn" value={name} onChange={(e) => setName(e.target.value)} disabled={!canManage} /></FormField>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField label={t("portfolioPage.currency")}>
                    <Select value={currency} onValueChange={setCurrency} disabled={!canManage}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="EUR">EUR</SelectItem>
                        <SelectItem value="GBP">GBP</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                        <SelectItem value="CHF">CHF</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label={t("portfolioPage.language")}>
                    <Select value={locale} onValueChange={setLocale} disabled={!canManage}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="en">English</SelectItem>
                        <SelectItem value="fr">Français</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                </div>
                <Button type="submit" disabled={busy || !canManage}>{t("action.save")}</Button>
              </form>
            </CardContent>
          </Card>

          {isOwner && (
            <Card className="mt-4 border-destructive/40">
              <CardHeader>
                <CardTitle className="text-destructive">{t("portfolioPage.danger")}</CardTitle>
              </CardHeader>
              <CardContent>
                <AlertDialog open={deleteTarget === currentPortfolio.id} onOpenChange={open => setDeleteTarget(open ? currentPortfolio.id : null)}>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive">
                      <Trash2 className="h-4 w-4 mr-2" />
                      {t("portfolioPage.delete")}
                    </Button>
                  </AlertDialogTrigger>
                  {deleteTarget === currentPortfolio.id && <PortfolioDeletion
                    key={currentPortfolio.id} id={currentPortfolio.id} name={currentPortfolio.name}
                  />}
                </AlertDialog>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="members" className="mt-4">
          <Card>
            <CardHeader><CardTitle>{t("portfolioPage.members")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <div className="text-xs text-muted-foreground border rounded-md p-3 mb-2 leading-relaxed">
                <strong>{t("profile.role.owner")}</strong> {t("portfolioPage.ownerHelp")}{" "}
                <strong>{t("profile.role.admin")}</strong> {t("portfolioPage.adminHelp")}{" "}
                <strong>{t("profile.role.editor")}</strong> {t("portfolioPage.editorHelp")}{" "}
                <strong>{t("profile.role.viewer")}</strong> {t("portfolioPage.viewerHelp")}
              </div>
              {currentMemberLoadError && (
                <div role="alert" className="flex items-center justify-between gap-3 text-sm text-destructive">
                  <span>{t("portfolioPage.unavailable")}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => void loadMembers()}>{t("common.retry")}</Button>
                </div>
              )}
              {visibleMembers.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm truncate">{(canManage ? m.email : null) ?? (m.user_id === user?.id ? (user?.email ?? t("portfolioPage.you")) : t("portfolioPage.member"))}</span>
                    {m.user_id === user?.id && <Badge variant="outline">{t("portfolioPage.you")}</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    {canManage && m.user_id !== user?.id && !(m.role === "owner" && !isOwner) ? (
                      <Select value={m.role} onValueChange={(v) => changeRole(m.id, v as Role)}>
                        <SelectTrigger aria-label={t("portfolioPage.role")}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {isOwner && <SelectItem value="owner">{t("profile.role.owner")}</SelectItem>}
                          <SelectItem value="admin">{t("profile.role.admin")}</SelectItem>
                          <SelectItem value="editor">{t("profile.role.editor")}</SelectItem>
                          <SelectItem value="viewer">{t("profile.role.viewer")}</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant="secondary" className="capitalize">{t(`profile.role.${m.role}`)}</Badge>
                    )}
                    {canManage && m.user_id !== user?.id && !(m.role === "owner" && !isOwner) && (
                      <Button size="icon" variant="ghost" aria-label={t("portfolioPage.removeMember")} onClick={() => removeMember(m.id, m.user_id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {canManage && (
            <Card className="mt-4">
              <CardHeader>
                <CardTitle>{t("portfolioPage.existing")}</CardTitle>
                <CardDescription>{t("portfolioPage.existingHelp")}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={addMember} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FormField htmlFor="ne" label={t("profile.emailTitle")} error={!!newEmail && !newEmailValid && t("login.invalid")}>
                      <Input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
                    </FormField>
                    <FormField label={t("portfolioPage.role")}>
                      <Select value={newRole} onValueChange={(v) => setNewRole(v as Role)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {isOwner && <SelectItem value="owner">{t("profile.role.owner")}</SelectItem>}
                          <SelectItem value="admin">{t("profile.role.admin")}</SelectItem>
                          <SelectItem value="editor">{t("profile.role.editor")}</SelectItem>
                          <SelectItem value="viewer">{t("profile.role.viewer")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormField>
                  </div>
                  <Button type="submit" disabled={!canAddMember}>{addBusy ? t("portfolioPage.adding") : t("portfolioPage.add")}</Button>
                </form>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="invitations" className="mt-4 space-y-4">
          {canManage && (
            <Card>
              <CardHeader><CardTitle>{t("portfolioPage.inviteTitle")}</CardTitle><CardDescription>{t("portfolioPage.inviteHelp")}</CardDescription></CardHeader>
              <CardContent>
                <form onSubmit={sendInvite} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-start">
                  <FormField label={t("profile.emailTitle")} error={!!inviteEmail && !inviteEmailValid && t("login.invalid")}>
                    <Input type="email" placeholder="email@example.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
                  </FormField>
                  <FormField label={t("portfolioPage.role")}>
                  <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {isOwner && <SelectItem value="owner">{t("profile.role.owner")}</SelectItem>}
                      <SelectItem value="admin">{t("profile.role.admin")}</SelectItem>
                      <SelectItem value="editor">{t("profile.role.editor")}</SelectItem>
                      <SelectItem value="viewer">{t("profile.role.viewer")}</SelectItem>
                    </SelectContent>
                  </Select>
                  </FormField>
                  <Button type="submit" className="sm:mt-[calc(1.25rem+var(--field-gap))]" disabled={busy || !inviteEmailValid}><Mail className="h-4 w-4 mr-2" />{t("portfolioPage.invite")}</Button>
                </form>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>{t("portfolioPage.pending")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {invites.length === 0 && <p className="text-sm text-muted-foreground">{t("portfolioPage.empty")}</p>}
              {invites.map((i) => (
                <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{i.email}</div>
                    <div className="text-xs text-muted-foreground">
                      <span className="capitalize">{t(`profile.role.${i.role}`)}</span> {t("portfolioPage.expires")} {formatDate(i.expires_at)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => copyInviteLink(i.token)}><Copy className="h-3.5 w-3.5 mr-1" />{t("portfolioPage.copy")}</Button>
                    {canManage && (
                      <Button size="icon" variant="ghost" aria-label={t("portfolioPage.cancelInvite")} onClick={() => revokeInvite(i.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

type DeletionStatus = "checking" | "ready" | "loan_history" | "cost_history" | "documents" | "deleted" | "failed";

async function requestDeletion(id: string, confirmation: string | null): Promise<DeletionStatus> {
  try {
    const { data, error } = await supabase.rpc("portfolio_deletion", { p_portfolio: id, p_confirm_name: confirmation });
    if (error) return "failed";
    if (data === "loan_history" || data === "cost_history" || data === "documents") return data;
    if (confirmation === null && data === "ready") return "ready";
    if (confirmation !== null && data === "deleted") return "deleted";
  } catch {
    // Without a confirmed response the user must reload before retrying.
  }
  return "failed";
}

function PortfolioDeletion({ id, name }: { id: string; name: string }) {
  const { t, locale } = useSettings();
  const fr = locale === "fr";
  const { refresh } = usePortfolio();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState<DeletionStatus>("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void requestDeletion(id, null).then(result => {
      if (!cancelled) setStatus(result);
    });
    return () => { cancelled = true; };
  }, [id]);

  const allowed = status === "ready" && !!name.trim() && confirmation === name && !busy;
  const remove = async () => {
    if (!allowed) return;
    setBusy(true);
    const result = await requestDeletion(id, confirmation);
    setBusy(false);
    setStatus(result);
    if (result !== "deleted") return;
    toast({ title: t("portfolioPage.deleted") });
    navigate("/", { replace: true });
    // The layout exposes a separate retry if the post-delete refresh fails.
    await refresh().catch(() => {});
  };

  const reason = {
    checking: t("common.loading"),
    failed: fr ? "Suppression non confirmée. Rechargez le portefeuille." : "Deletion not confirmed. Reload the portfolio.",
    loan_history: fr ? "Suppression impossible : les emprunts actifs ou remboursés et les paiements d’emprunt doivent être conservés."
      : "Deletion is blocked to preserve active or repaid loans and loan payment history.",
    cost_history: fr ? "Suppression impossible : les paiements de dépenses doivent être conservés, même après annulation."
      : "Deletion is blocked to preserve cost payments, including reversed payments.",
    documents: fr ? "Des documents de bail ou d’emprunt sont encore stockés. Supprimez-les séparément et attendez la fin du nettoyage."
      : "Lease or loan documents are still stored. Remove them separately and wait for file cleanup.",
    deleted: t("portfolioPage.deleted"),
    ready: null,
  }[status];
  return (
    <AlertDialogContent onEscapeKeyDown={e => { if (busy) e.preventDefault(); }}>
      <AlertDialogHeader>
        <AlertDialogTitle>{t("portfolioPage.confirm")}</AlertDialogTitle>
        <AlertDialogDescription>
          {status === "ready" ? <>
            {t("portfolioPage.before")} <strong>{name}</strong> {t("portfolioPage.after")}
            {" "}{fr ? "Cela inclut les évaluations, les brouillons d’emprunt et les emprunts annulés."
              : "This includes valuations, loan drafts and cancelled loans."}
            <br /><br />
            {t("portfolioPage.typeName")}
            <span className="block break-words font-mono mt-1">{name}</span>
          </> : reason ?? t("portfolioPage.deleteError")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {status === "ready" && <Input
        disabled={busy} value={confirmation} onChange={e => setConfirmation(e.target.value)}
        aria-label={t("portfolioPage.confirmName")} placeholder={t("portfolioPage.confirmName")}
      />}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>{t("action.cancel")}</AlertDialogCancel>
        <AlertDialogAction
          disabled={!allowed}
          onClick={e => { e.preventDefault(); void remove(); }}
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        >
          {busy ? t("portfolioPage.deleting") : t("portfolioPage.delete")}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
