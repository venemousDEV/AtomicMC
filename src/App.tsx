// Top-level routing: the app layout wraps all four pages.
// HashRouter is used instead of BrowserRouter because Tauri serves the
// frontend from a custom protocol where `#/route` style URLs are safest.

import { HashRouter, Route, Routes } from "react-router";

import AppLayout from "@/components/AppLayout";
import InstancesPage from "@/pages/InstancesPage";
import AccountsPage from "@/pages/AccountsPage";
import SettingsPage from "@/pages/SettingsPage";
import AboutPage from "@/pages/AboutPage";

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<InstancesPage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="about" element={<AboutPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
