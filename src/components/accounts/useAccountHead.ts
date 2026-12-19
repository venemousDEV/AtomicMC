// React hook that loads the player-head picture for an offline account and
// redraws it whenever a skin is assigned or removed. Non-offline accounts
// have no local skin, so they get `null` and keep the initial avatar.

import { useEffect, useState } from "react";

import { readPlayerHead } from "@/components/accounts/playerHead";
import { SKINS_CHANGED_EVENT } from "@/components/accounts/skinEvents";
import type { Account } from "@/lib/accounts";

/** Head picture data URL for `account`, or null when there is none. */
export function useAccountHead(account: Account | null): string | null {
  const uuid = account?.type === "offline" ? account.uuid : null;
  const username = account?.username ?? "";
  const [url, setUrl] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  // Redraw after the Skins section assigns or removes a skin.
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener(SKINS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(SKINS_CHANGED_EVENT, bump);
  }, []);

  useEffect(() => {
    if (uuid === null) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    void readPlayerHead(uuid, username).then((next) => {
      if (!cancelled && next !== "") setUrl(next);
    });
    return () => {
      cancelled = true;
    };
  }, [uuid, username, version]);

  return url;
}
