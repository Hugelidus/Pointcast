import { useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { NAV_ITEMS } from "./data/nav";
import { Dashboard } from "./pages/Dashboard";
import { Settings } from "./pages/Settings";

export type Page = "dashboard" | "settings";

export function App() {
  const [page, setPage] = useState<Page>("dashboard");
  return (
    <div className="app-shell">
      <Sidebar items={NAV_ITEMS} page={page} onNavigate={setPage} />
      <main className="content">{page === "dashboard" ? <Dashboard /> : <Settings />}</main>
    </div>
  );
}
