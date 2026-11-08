// About page: shows launcher info from the Rust backend via `get_app_info`.

import { useEffect, useState } from "react";

import { getAppInfo, type AppInfo } from "@/lib/app-info";

/**
 * Shows the app name, version and launcher root folder from the backend.
 * Handles the three states every async action needs (AGENTS.md): loading,
 * error and success.
 */
export default function AboutPage() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getAppInfo()
      .then((value) => {
        if (!cancelled) setInfo(value);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(String(err));
      });

    // React may unmount the page before the promise resolves; ignore that
    // result so we don't set state on a dead component.
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h1 className="mb-6 text-xl font-semibold">About</h1>

      {error ? (
        <p className="text-destructive text-sm">
          Could not load app info: {error}
        </p>
      ) : !info ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : (
        <dl className="max-w-md divide-y rounded-lg border">
          <Row label="App name" value={info.appName} />
          <Row label="App version" value={info.appVersion} />
          <Row label="Root folder" value={info.rootDir} />
        </dl>
      )}
    </div>
  );
}

/** One "label — value" line in the info list. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium break-all">{value}</dd>
    </div>
  );
}
