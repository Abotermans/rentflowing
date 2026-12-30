import { useUiText } from "@/i18n/UiText";
import { FormField } from "@/components/shared/FormField";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Building2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { isValidEmail } from "@/lib/validation";
import { safeReturnPath } from "@/lib/safeReturnPath";
import { useSignupAvailability } from "@/hooks/useSignupAvailability";

export default function Signup() {
  const t = useUiText();
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const inviteToken = params.get("invite");
  const returnPath = inviteToken && /^[a-z0-9-]{1,128}$/i.test(inviteToken)
    ? `/accept-invite/${inviteToken}`
    : safeReturnPath(params.get("next"));
  const { toast } = useToast();
  const signupAvailability = useSignupAvailability();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const loginPath = returnPath === "/" ? "/login" : `/login?next=${encodeURIComponent(returnPath)}`;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupAvailability === "disabled" || signupAvailability === "checking") return;
    if (!isValidEmail(email)) {
      toast({ title: t("account.check"), description: t("account.invalidSignup"), variant: "destructive" });
      return;
    }
    if (password.length < 8) {
      toast({ title: t("account.short"), description: t("account.min"), variant: "destructive" });
      return;
    }
    setBusy(true);
    const { error, session } = await signUp(email, password, firstName, lastName, returnPath);
    setBusy(false);
    if (error) {
      if ("code" in error && error.code === "signup_disabled") {
        toast({
          title: t("account.closed"),
          description: t("account.closedHelp"),
          variant: "destructive",
        });
        return;
      }
      toast({ title: t("account.signupError"), description: error.message, variant: "destructive" });
      return;
    }
    if (!session) {
      setConfirmationPending(true);
      return;
    }
    toast({ title: t("account.welcome"), description: t("account.ready") });
    navigate(returnPath, { replace: true });
  };

  if (confirmationPending) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{t("account.check")}</CardTitle>
            <CardDescription>{t("account.sentTo")} {email}{t("account.afterConfirm")}</CardDescription>
          </CardHeader>
          <CardContent><Button asChild className="w-full"><Link to={loginPath}>{t("account.confirmSignIn")}</Link></Button></CardContent>
        </Card>
      </div>
    );
  }

  if (signupAvailability === "checking" || signupAvailability === "disabled") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{signupAvailability === "disabled" ? t("account.closed") : t("account.checking")}</CardTitle>
            <CardDescription>{signupAvailability === "disabled"
              ? t("account.closedHelp")
              : t("account.checkingHelp")}</CardDescription>
          </CardHeader>
          <CardContent><Button asChild className="w-full"><Link to={loginPath}>{t("login.signIn")}</Link></Button></CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
            <Building2 className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">{t("account.signup")}</CardTitle>
          <CardDescription>{inviteToken ? t("account.inviteSignup") : t("account.auto")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField htmlFor="firstName" label={t("profile.firstName")}>
                <Input id="firstName" required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </FormField>
              <FormField htmlFor="lastName" label={t("profile.lastName")}>
                <Input id="lastName" required value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </FormField>
            </div>
            <FormField htmlFor="email" label={t("profile.emailTitle")}>
              <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </FormField>
            <FormField htmlFor="password" label={t("login.password")} hint={t("account.minHint")} error={!!password && password.length < 8 && t("account.min")}>
              <Input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            </FormField>
            <Button type="submit" className="w-full" disabled={busy}>{busy ? t("account.creating") : t("account.register")}</Button>
            <p className="text-sm text-center text-muted-foreground">
              {t("account.already")} <Link to={loginPath} className="text-primary hover:underline">{t("login.signIn")}</Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
