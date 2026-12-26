import AdminMenu from "@/components/Admin/AdminMenu";
import { assistantProvider } from "@/lib/assistant/agent";

// The phone's "Menu" tab: all admin menus (desktop has them in the sidebar).
export default function AdminMenuPage() {
  return <AdminMenu assistant={assistantProvider() !== null} />;
}
