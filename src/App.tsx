// Top-level routing: the app layout wraps all four pages.
// HashRouter is used instead of BrowserRouter because Tauri serves the
// frontend from a custom protocol where `#/route` style URLs are safest.

import { HashRouter, Route, Routes } from "react-router";

import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/i18n";
import AppLayout from "@/components/AppLayout";
import InstancesPage from "@/pages/InstancesPage";
import AccountsPage from "@/pages/AccountsPage";
import SettingsPage from "@/pages/SettingsPage";
import AboutPage from "@/pages/AboutPage";

export default function App() {
  return (
    <I18nProvider>
      <HashRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<InstancesPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="about" element={<AboutPage />} />
          </Route>
        </Routes>
        {/* Toast notifications, shown bottom-right on top of everything. */}
        <Toaster position="bottom-right" richColors={false} />
      </HashRouter>
    </I18nProvider>
  );
}
