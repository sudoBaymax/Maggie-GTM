"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  Home,
  Kanban,
  Mail,
  Users2,
  Plug,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useState } from "react";

const navItems = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/crm", label: "CRM", icon: Kanban },
  { href: "/email", label: "Email", icon: Mail },
  { href: "/linkedin", label: "LinkedIn", icon: Users2 },
  { href: "/connectors", label: "Connectors", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
    {/* Spacer: occupies space in the flex layout so main content shifts when
        the sidebar collapses. The actual sidebar is position:fixed and overlays
        this spacer. */}
    <div
      className={`shrink-0 transition-all duration-200 ${
        collapsed ? "w-16" : "w-56"
      }`}
      aria-hidden="true"
    />
    <aside
      className={`fixed left-0 top-0 h-full bg-[#111] text-white flex flex-col transition-all duration-200 z-50 ${
        collapsed ? "w-16" : "w-56"
      }`}
    >
      {/* Logo — green background to match the logo image */}
      <div className="bg-[#c1ff72] px-4 py-3">
        <Image
          src="/maggie-logo.png"
          alt="Maggie"
          width={100}
          height={25}
          className="h-auto shrink-0"
        />
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-3 px-2 space-y-px overflow-y-auto">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] transition-colors ${
                isActive
                  ? "bg-white/10 text-white font-medium"
                  : "text-white/50 hover:text-white/80 hover:bg-white/[0.04]"
              }`}
              title={collapsed ? item.label : undefined}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && item.label}
            </Link>
          );
        })}
      </nav>

      {/* User */}
      <div className="border-t border-white/[0.06] p-3">
        {!collapsed && session?.user && (
          <div className="flex items-center gap-2.5 px-2 py-1.5 mb-2">
            <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center text-white/60 text-[10px] font-medium shrink-0">
              {session.user.name?.charAt(0) || "U"}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] text-white/80 truncate">
                {session.user.name}
              </p>
              <p className="text-[10px] text-white/30 truncate">
                {session.user.email}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex items-center gap-2 px-3 py-1.5 rounded-md text-[12px] text-white/25 hover:text-white/50 transition-colors flex-1"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && "Sign out"}
          </button>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-md text-white/25 hover:text-white/50 transition-colors"
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </aside>
    </>
  );
}
