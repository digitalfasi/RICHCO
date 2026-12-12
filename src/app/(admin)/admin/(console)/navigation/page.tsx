"use client";
import Link from "next/link";
import { NavigationManager } from "@/components/admin/NavigationManager";
import { PageHeader } from "@/components/admin/ui";

export default function Navigation() {
  return (
    <>
      <PageHeader title="Menus & Links" sub="Header, mobile, and footer links. Also accessible under Pages & Menus.">
        <Link className="adm-btn sec" href="/admin/pages">← Pages & Menus</Link>
      </PageHeader>
      <NavigationManager />
    </>
  );
}
