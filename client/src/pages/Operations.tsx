import { LiveManualSalesPos } from "@/pages/LiveManualSalesPos";
import { LiveStaffBoard } from "@/pages/LiveStaffBoard";
import { LiveAdminDashboard } from "@/pages/LiveAdminDashboard";
import { LiveQrManagement } from "@/pages/LiveQrManagement";
import { LiveAdminManagement } from "@/pages/LiveAdminManagement";

// Thin router for the four staff-facing surfaces. All real UI and data
// fetching lives in the Live* pages; this file used to also carry several
// orphaned mock/placeholder components (fake QR codes via api.qrserver.com,
// hardcoded "—" dashboard stats, a static 3-order demo board) left over from
// an earlier prototype. They were never reachable from any route and have
// been removed to avoid confusion with the real, wired-up implementations.
export default function Operations({ page = "staff" }: { page?: "staff" | "pos" | "admin" | "qr" | "manage" }) {
  switch (page) {
    case "admin":
      return <LiveAdminDashboard />;
    case "qr":
      return <LiveQrManagement />;
    case "manage":
      return <LiveAdminManagement />;
    case "pos":
      return <LiveManualSalesPos />;
    case "staff":
    default:
      return <LiveStaffBoard />;
  }
}
