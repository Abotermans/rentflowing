import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Building2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/FormField";
import { useUiText } from "@/i18n/UiText";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { isValidEmail } from "@/lib/validation";
import { safeReturnPath } from "@/lib/safeReturnPath";
import { useSignupAvailability } from "@/hooks/useSignupAvailability";

export default function Login() {
  const t = useUiText();
  const [attempted, setAttempted] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const nextParam = new URLSearchParams(location.search).get("next");
  const nextPath = nextParam ? safeReturnPath(nextParam) : "/";
  const { toast } = useToast();
  const signupAvailability = useSignupAvailability();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const emailValid = email.trim().length > 0 && isValidEmail(email);
  const emailError = !email.trim() ? t("login.required") : !emailValid ? t("login.invalid") : undefined;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!emailValid || !password) {
      e.currentTarget.querySelector<HTMLInputElement>(emailValid ? "#password" : "#email")?.focus();
      return;
    }
    setBusy(true);
    const { error } = await signIn(email, password);
    setBusy(false);
    if (error) {
      toast({ title: t("login.failed"), description: error.message, variant: "destructive" });
      return;
    }
    const from = safeReturnPath((location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? nextPath);
    navigate(from, { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
            <Building2 className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">{t("login.signIn")}</CardTitle>
          <CardDescription>{t("login.access")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={onSubmit} className="space-y-4">
            <FormField htmlFor="email" label={t("tenants.email")} error={attempted && emailError}>
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </FormField>
            <FormField htmlFor="password" label={t("login.password")} error={attempted && !password && t("login.required")}>
              <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </FormField>
            <div className="text-right">
              <Link to="/forgot-password" className="text-xs text-primary hover:underline">{t("login.forgot")}</Link>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>{busy ? t("login.busy") : t("login.signIn")}</Button>
            <p className="min-h-5 text-sm text-center text-muted-foreground">
              {signupAvailability !== "disabled" && signupAvailability !== "checking" && (
                <>{t("login.new")} <Link to={nextPath === "/" ? "/signup" : `/signup?next=${encodeURIComponent(nextPath)}`} className="text-primary hover:underline">{t("login.create")}</Link></>
              )}
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
