import { hasSupabaseConfig } from "./lib/supabase.js";
import { shareTokenFromUrl, demoSectionFromPath } from "./app/entryRoutes.js";
import { FormalWorkspace } from "./app/FormalWorkspace.jsx";
import { Shell, ConfigMissing } from "./app/WorkspaceShell.jsx";
import { DemoApp } from "./demo/DemoApp.jsx";
import { PublicShare } from "./components/share/PublicShare.jsx";
import MobileAccessGate from "./app/MobileAccessGate.jsx";

export default function App() {
  const demoSection = demoSectionFromPath();
  if (demoSection) return <MobileAccessGate><DemoApp initialSection={demoSection} /></MobileAccessGate>;

  const token = shareTokenFromUrl();
  const missingConfig = <Shell><ConfigMissing /></Shell>;
  if (token) return hasSupabaseConfig ? <PublicShare token={token} /> : missingConfig;

  return <MobileAccessGate>{hasSupabaseConfig ? <FormalWorkspace /> : missingConfig}</MobileAccessGate>;
}
