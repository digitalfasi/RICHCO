import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { UiProvider } from "@/components/admin/ui";
import { createClient } from "@/lib/supabase/server";

/** Server-side gate for every admin page: signed-in, non-guest, role admin/staff — otherwise redirect. (APIs and RLS re-check independently.) */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.is_anonymous) redirect("/admin/login");
  const [{ data: isStaff }, { data: isAdmin }] = await Promise.all([db.rpc("is_staff"), db.rpc("is_admin")]);
  if (!isStaff) redirect("/admin/login?denied=1");
  return <UiProvider role={isAdmin ? "admin" : "staff"}><AdminShell role={isAdmin ? "admin" : "staff"} email={data.user.email ?? ""}>{children}</AdminShell></UiProvider>;
}