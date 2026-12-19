// Settings → Downloads: offline mode (saved instantly), proxy and mirror
// rules (edited as a draft and saved with the bar at the bottom of the page).

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { SettingsRow } from "@/components/instances/SettingsRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import type { LauncherConfig, MirrorRule } from "@/lib/config";

interface DownloadSettingsProps {
  /** Whether the launcher is in offline mode. */
  offlineMode: boolean;
  /** Saved proxy address, or null when connecting directly. */
  proxyUrl: string | null;
  /** Mirror rules tried before the original download address. */
  downloadMirrors: MirrorRule[];
  /** Updates draft fields saved with the page's save bar. */
  onUpdate: (patch: Partial<LauncherConfig>) => void;
  /** Saves an instant field (offline mode) right away. */
  onInstantUpdate: (patch: Partial<LauncherConfig>) => void;
  /** True while an instant save is in flight. */
  instantSaving: boolean;
}

/** Whether a proxy address is empty or starts with an allowed scheme. */
function isValidProxyUrl(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed === "" ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("socks5://")
  );
}

/** Downloads section of the Settings page. */
export function DownloadSettings({
  offlineMode,
  proxyUrl,
  downloadMirrors,
  onUpdate,
  onInstantUpdate,
  instantSaving,
}: DownloadSettingsProps) {
  const { t } = useI18n();
  const [proxyError, setProxyError] = useState<string | null>(null);

  /** Validates and tidies the proxy field when it loses focus. */
  function handleProxyBlur() {
    const value = proxyUrl ?? "";
    const trimmed = value.trim();
    if (trimmed === "") {
      setProxyError(null);
      if (proxyUrl !== null) onUpdate({ proxyUrl: null });
      return;
    }
    if (!isValidProxyUrl(trimmed)) {
      setProxyError(t("settings.downloads.proxyInvalid"));
      return;
    }
    setProxyError(null);
    if (trimmed !== value) onUpdate({ proxyUrl: trimmed });
  }

  /** Applies a draft edit to one mirror rule. */
  function updateMirror(index: number, patch: Partial<MirrorRule>) {
    onUpdate({
      downloadMirrors: downloadMirrors.map((rule, ruleIndex) =>
        ruleIndex === index ? { ...rule, ...patch } : rule,
      ),
    });
  }

  /** Adds a blank mirror rule to the draft. */
  function addMirror() {
    onUpdate({ downloadMirrors: [...downloadMirrors, { from: "", to: "" }] });
  }

  /** Removes one mirror rule from the draft. */
  function removeMirror(index: number) {
    onUpdate({
      downloadMirrors: downloadMirrors.filter((_, ruleIndex) => ruleIndex !== index),
    });
  }

  return (
    <section aria-labelledby="settings-downloads-title" className="flex flex-col">
      <h2 id="settings-downloads-title" className="text-title font-medium text-foreground">
        {t("settings.sections.downloads")}
      </h2>

      <div className="settings-list mt-2 flex flex-col">
        <SettingsRow
          label={t("settings.downloads.offline")}
          help={t("settings.downloads.offlineHelp")}
          htmlFor="settings-offline-mode"
        >
          <div className="flex w-full justify-end">
            <Switch
              id="settings-offline-mode"
              checked={offlineMode}
              onCheckedChange={(checked) => onInstantUpdate({ offlineMode: checked })}
              disabled={instantSaving}
              aria-label={t("settings.downloads.offline")}
            />
          </div>
        </SettingsRow>

        <SettingsRow
          label={t("settings.downloads.proxy")}
          help={t("settings.downloads.proxyHelp")}
          error={proxyError ?? undefined}
          errorId="settings-proxy-error"
          htmlFor="settings-proxy-url"
          wide
        >
          <Input
            id="settings-proxy-url"
            value={proxyUrl ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              onUpdate({ proxyUrl: value === "" ? null : value });
              if (proxyError !== null && isValidProxyUrl(value)) {
                setProxyError(null);
              }
            }}
            onBlur={handleProxyBlur}
            placeholder={t("settings.downloads.proxyPlaceholder")}
            aria-invalid={proxyError !== null || undefined}
            aria-describedby={proxyError !== null ? "settings-proxy-error" : undefined}
            spellCheck={false}
            autoComplete="off"
          />
        </SettingsRow>

        <SettingsRow
          label={t("settings.downloads.mirrors")}
          help={t("settings.downloads.mirrorsHelp")}
          wide
        >
          <div className="flex flex-col gap-3">
            {downloadMirrors.length === 0 ? (
              <p className="text-meta text-muted-foreground">
                {t("settings.downloads.noMirrors")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {downloadMirrors.map((rule, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                      <Input
                        value={rule.from}
                        onChange={(event) =>
                          updateMirror(index, { from: event.target.value })
                        }
                        placeholder={t("settings.downloads.mirrorFromPlaceholder")}
                        aria-label={t("settings.downloads.mirrorFrom", {
                          index: index + 1,
                        })}
                        spellCheck={false}
                        autoComplete="off"
                      />
                      <Input
                        value={rule.to}
                        onChange={(event) =>
                          updateMirror(index, { to: event.target.value })
                        }
                        placeholder={t("settings.downloads.mirrorToPlaceholder")}
                        aria-label={t("settings.downloads.mirrorTo", {
                          index: index + 1,
                        })}
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </div>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeMirror(index)}
                          aria-label={`${t("settings.downloads.removeMirror")} ${index + 1}`}
                        >
                          <Trash2 strokeWidth={1.75} aria-hidden />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">
                        {t("settings.downloads.removeMirror")}
                      </TooltipContent>
                    </Tooltip>
                  </li>
                ))}
              </ul>
            )}

            <div>
              <Button type="button" variant="secondary" size="sm" onClick={addMirror}>
                <Plus strokeWidth={1.75} aria-hidden />
                {t("settings.downloads.addMirror")}
              </Button>
            </div>
          </div>
        </SettingsRow>
      </div>
    </section>
  );
}
