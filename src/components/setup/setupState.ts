// Remembers whether the first-run setup has been completed. The backend has no
// onboarding flag, so the choice lives in localStorage (with an in-memory
// fallback for the rare case where storage is blocked).

const SETUP_COMPLETE_KEY = "atomicmc-setup-complete";

/** Where the user wants to go after setup ends. */
export type SetupDestination = "instances" | "create" | "import";

let completedInMemory = false;

/** True once the user finished or skipped the first-run setup. */
export function isSetupComplete(): boolean {
  if (completedInMemory) return true;
  try {
    return localStorage.getItem(SETUP_COMPLETE_KEY) === "true";
  } catch {
    // Storage blocked: setup can still be shown each launch.
    return false;
  }
}

/** Marks the first-run setup as done so it is shown only once. */
export function markSetupComplete(): void {
  completedInMemory = true;
  try {
    localStorage.setItem(SETUP_COMPLETE_KEY, "true");
  } catch {
    // The in-memory flag still hides setup for this session.
  }
}
