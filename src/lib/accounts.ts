// Typed wrappers around the account Tauri commands. Accounts are stored in
// accounts.json by the backend; the file marks one account as the default.

import { invoke } from "@tauri-apps/api/core";

/** Account kinds the backend knows. Microsoft arrives in a later phase. */
export type AccountType = "offline" | "microsoft";

/** Extra fields that depend on the account type (empty for offline). */
export interface AccountData {
  kind: string;
}

/** One stored account. */
export interface Account {
  /** "offline" or "microsoft" (the `type` field in accounts.json). */
  type: AccountType;
  username: string;
  /** The account's identity; used by set-default and remove. */
  uuid: string;
  data: AccountData;
}

/** What `list_accounts` returns: every account plus the default one's UUID. */
export interface AccountsView {
  accounts: Account[];
  defaultUuid: string | null;
}

/**
 * DOM event fired after any account change. The sidebar shows the default
 * account and listens for this instead of pulling in a state library.
 */
export const ACCOUNTS_CHANGED_EVENT = "atomicmc:accounts-changed";

/** Tells listeners (the sidebar) that accounts changed. */
export function notifyAccountsChanged(): void {
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
}

/** Returns every account and which one is the default. */
export function listAccounts(): Promise<AccountsView> {
  return invoke<AccountsView>("list_accounts");
}

/** Adds an offline account and returns it (validation happens in Rust). */
export function addOfflineAccount(username: string): Promise<Account> {
  return invoke<Account>("add_offline_account", { username });
}

/**
 * Returns the UUID the backend would give this offline username. The
 * add-account form shows it before the account is saved.
 */
export function previewOfflineUuid(username: string): Promise<string> {
  return invoke<string>("preview_offline_uuid", { username });
}

/** Removes an account by UUID. */
export function removeAccount(uuid: string): Promise<void> {
  return invoke<void>("remove_account", { uuid });
}

/** Makes an account the default one. */
export function setDefaultAccount(uuid: string): Promise<void> {
  return invoke<void>("set_default_account", { uuid });
}
