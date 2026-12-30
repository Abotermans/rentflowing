import { Link, useNavigate } from "react-router-dom";
import { User, LogOut, Settings, UserCircle, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSettings } from "@/context/SettingsContext";

export function UserMenu({ expanded = false }: { expanded?: boolean }) {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const { t } = useSettings();
  const navigate = useNavigate();
  const displayName = typeof user?.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()
    ? user.user_metadata.full_name : user?.email?.split("@")[0] ?? t("userMenu.account");

  const initials = (user?.email?.[0] ?? "U").toUpperCase();

  const handleSignOut = async () => {
    const { error } = await signOut();
    if (error) {
      toast({ title: t("userMenu.signOutFailed"), description: error.message, variant: "destructive" });
      return;
    }
    navigate("/login", { replace: true });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size={expanded ? "default" : "icon"} className={expanded ? "h-auto min-h-12 w-full justify-start gap-3 px-2 py-2" : "rounded-full bg-primary/10"} aria-label={t("userMenu.account")} title={t("userMenu.account")}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials}</span>
          {expanded && <span className="min-w-0 text-left"><span className="block truncate text-xs font-semibold">{displayName}</span><span className="block truncate text-xs text-muted-foreground">{t("userMenu.signedIn")}</span></span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col">
          <span className="text-sm font-medium truncate">{user?.email}</span>
          <span className="text-xs text-muted-foreground">{t("userMenu.signedIn")}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile"><UserCircle className="h-4 w-4 mr-2" />{t("userMenu.profile")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/portfolio/settings"><Briefcase className="h-4 w-4 mr-2" />{t("userMenu.portfolioSettings")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/settings"><Settings className="h-4 w-4 mr-2" />{t("userMenu.appSettings")}</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut}>
          <LogOut className="h-4 w-4 mr-2" />{t("userMenu.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
