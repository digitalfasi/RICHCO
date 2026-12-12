import { LoginForm } from "@/components/admin/LoginForm";

export const metadata = { title: "Sign in — RICHCO Admin" };
export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  return <div className="adm-center"><LoginForm denied={!!(await searchParams).denied} /></div>;
}