// "Add Ely.by account" slide-over: signs in to an authlib-injector account
// server (Ely.by by default). The password can be revealed while typing, an
// optional two-factor code is sent after the password with a colon (Ely.by's
// rule), and "More options" reveals the API root for other compatible servers.

import { useEffect, useState, type FormEvent } from "react";
import {
  ChevronDown,
  CircleAlert,
  Eye,
  EyeOff,
  Info,
  LoaderCircle,
  LogIn,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import CodeSlots from "@/components/reactbits/CodeSlots";
import { SlideOver } from "@/components/SlideOver";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n";
import {
  ELY_BY_API_ROOT,
  addAuthlibAccount,
  type Account,
} from "@/lib/accounts";

interface AddAuthlibAccountSlideOverProps {
  /** Controlled open state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new (or re-signed-in) account once the backend stored it. */
  onAdded: (account: Account) => void;
}

/** Form panel that signs in to an Ely.by (or compatible) account. */
export function AddAuthlibAccountSlideOver({
  open,
  onOpenChange,
  onAdded,
}: AddAuthlibAccountSlideOverProps) {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [twoFactor, setTwoFactor] = useState("");
  const [apiRoot, setApiRoot] = useState("");
  const [moreOptions, setMoreOptions] = useState(false);
  const [adding, setAdding] = useState(false);

  // Clear the form on close, while the panel is hidden, so the next opening
  // starts blank without showing the previous attempt during the slide-in.
  useEffect(() => {
    if (!open) {
      setUsername("");
      setPassword("");
      setShowPassword(false);
      setTwoFactor("");
      setApiRoot("");
      setMoreOptions(false);
      setAdding(false);
    }
  }, [open]);

  const canSubmit =
    username.trim() !== "" && password !== "" && !adding;

  /** Keeps the panel open while the sign-in request is running. */
  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && adding) return;
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setAdding(true);
    try {
      // Ely.by two-factor accounts expect "password:code".
      const code = twoFactor.trim().replace(/^:+/, "");
      const sentPassword = code === "" ? password : `${password}:${code}`;
      const root = apiRoot.trim() === "" ? ELY_BY_API_ROOT : apiRoot.trim();
      const created = await addAuthlibAccount(root, username.trim(), sentPassword);
      toast.success(t("accounts.authlib.added", { name: created.username }));
      onAdded(created);
      onOpenChange(false);
    } catch (err: unknown) {
      // The backend's message is already readable and never repeats the password.
      toast.error(t("accounts.authlib.failed"), { description: String(err) });
    } finally {
      setAdding(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onOpenChange={handleOpenChange}
      title={t("accounts.authlib.title")}
      description={t("accounts.authlib.description")}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={() => handleOpenChange(false)}
            disabled={adding}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form="add-authlib-account-form"
            disabled={!canSubmit}
          >
            {adding ? (
              <>
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
                {t("accounts.authlib.adding")}
              </>
            ) : (
              <>
                <LogIn strokeWidth={1.75} aria-hidden />
                {t("accounts.authlib.add")}
              </>
            )}
          </Button>
        </>
      }
    >
      <form
        id="add-authlib-account-form"
        onSubmit={(event) => void handleSubmit(event)}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="authlib-username">
            {t("accounts.authlib.username")}
            <span aria-hidden className="text-danger"> *</span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="authlib-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder={t("accounts.authlib.usernamePlaceholder")}
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-required="true"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="authlib-password">
            {t("accounts.authlib.password")}
            <span aria-hidden className="text-danger"> *</span>
            <span className="sr-only"> (required)</span>
          </Label>
          <div className="relative">
            <Input
              id="authlib-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              spellCheck={false}
              aria-required="true"
              className="pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={
                showPassword
                  ? t("accounts.authlib.hidePassword")
                  : t("accounts.authlib.showPassword")
              }
              aria-pressed={showPassword}
              className={cn(
                "absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-md",
                "text-muted-foreground hover:text-foreground",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              )}
            >
              {showPassword ? (
                <EyeOff className="size-4" strokeWidth={1.75} aria-hidden />
              ) : (
                <Eye className="size-4" strokeWidth={1.75} aria-hidden />
              )}
            </button>
          </div>
        </div>

        {/* React Bits CodeSlots: the optional six-digit two-factor code. */}
        <div
          role="group"
          aria-labelledby="authlib-two-factor-label"
          aria-describedby="authlib-two-factor-help"
          className="flex flex-col gap-1.5"
        >
          <span
            id="authlib-two-factor-label"
            className="flex items-center gap-2 text-body font-medium text-foreground select-none"
          >
            {t("accounts.authlib.twoFactor")}
          </span>
          <CodeSlots
            value={twoFactor}
            onChange={setTwoFactor}
            length={6}
            slotSize={42}
            gap={6}
            radius={8}
            bounce={0}
            accentColor="var(--primary)"
            inkColor="var(--foreground)"
            slotColor="var(--card)"
            digitColor="var(--foreground)"
            dangerColor="var(--danger)"
            ariaLabel={t("accounts.authlib.twoFactor")}
            className="self-start"
          />
          <p
            id="authlib-two-factor-help"
            className="flex items-start gap-1.5 text-meta text-muted-foreground"
          >
            <Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>{t("accounts.authlib.twoFactorHelp")}</span>
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-md border border-border px-3 py-2">
          <button
            type="button"
            onClick={() => setMoreOptions((openOptions) => !openOptions)}
            aria-expanded={moreOptions}
            aria-controls="authlib-more-options"
            className="flex items-center justify-between gap-2 text-left text-meta font-medium text-foreground"
          >
            {t("accounts.authlib.moreOptions")}
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                moreOptions && "rotate-180",
              )}
              strokeWidth={1.75}
              aria-hidden
            />
          </button>
          {moreOptions && (
            <div
              id="authlib-more-options"
              className="flex flex-col gap-1.5 border-t border-border pt-2"
            >
              <Label htmlFor="authlib-api-root">
                {t("accounts.authlib.apiRoot")}
              </Label>
              <Input
                id="authlib-api-root"
                value={apiRoot}
                onChange={(event) => setApiRoot(event.target.value)}
                placeholder={ELY_BY_API_ROOT}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="authlib-api-root-help"
              />
              <p
                id="authlib-api-root-help"
                className="text-meta text-muted-foreground"
              >
                {t("accounts.authlib.apiRootHelp")}
              </p>
            </div>
          )}
        </div>

        <p className="flex items-start gap-2 text-meta text-muted-foreground">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden strokeWidth={1.75} />
          <span>
            {t("accounts.authlib.info")} {t("accounts.authlib.relogin")}
          </span>
        </p>
      </form>
    </SlideOver>
  );
}
