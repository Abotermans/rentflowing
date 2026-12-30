import { useUiText } from "@/i18n/UiText";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/FormField";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { isValidEmail } from "@/lib/validation";

export default function ForgotPassword() {
  const t = useUiText();
  const { resetPasswordForEmail } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const emailValid = email.trim().length > 0 && isValidEmail(email);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailValid) {
      toast({ title: t("account.check"), description: t("login.invalid"), variant: "destructive" });
      return;
    }
    setBusy(true);
    const { error } = await resetPasswordForEmail(email);
    setBusy(false);
    if (error) {
      toast({ title: t("account.sendError"), description: error.message, variant: "destructive" });
      return;
    }
    setSent(true);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("account.reset")}</CardTitle>
          <CardDescription>{t("account.resetHelp")}</CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{t("account.exists")} <strong>{email}</strong>{t("account.sent")}</p>
              <Button asChild variant="outline" className="w-full"><Link to="/login">{t("account.back")}</Link></Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <FormField htmlFor="email" label={t("profile.emailTitle")} error={!!email && !emailValid && t("login.invalid")}>
                <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </FormField>
              <Button type="submit" className="w-full" disabled={busy || !emailValid}>{busy ? t("account.sending") : t("account.send")}</Button>
              <p className="text-sm text-center"><Link to="/login" className="text-primary hover:underline">{t("account.back")}</Link></p>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
