import { useUiText } from "@/i18n/UiText";
import { FormField } from "@/components/shared/FormField";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";

export default function ResetPassword() {
  const t = useUiText();
  const { loading, passwordRecovery, updatePassword } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordRecovery) return;
    setBusy(true);
    const { error } = await updatePassword(password);
    setBusy(false);
    if (error) {
      toast({ title: t("profile.passwordFailed"), description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: t("account.updated") });
    navigate("/", { replace: true });
  };

  if (loading) {
    return <div role="status" className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">{t("account.verifying")}</div>;
  }

  if (!passwordRecovery) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{t("account.requiredLink")}</CardTitle>
            <CardDescription>{t("account.open")}</CardDescription>
          </CardHeader>
          <CardContent><Button asChild className="w-full"><Link to="/forgot-password">{t("account.request")}</Link></Button></CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("account.set")}</CardTitle>
          <CardDescription>{t("account.strong")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField htmlFor="password" label={t("profile.newPassword")}>
              <Input id="password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            </FormField>
            <Button type="submit" className="w-full" disabled={busy}>{busy ? t("account.saving") : t("profile.updatePassword")}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
