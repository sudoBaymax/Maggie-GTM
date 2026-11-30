import SessionProvider from "@/components/layout/SessionProvider";
import Sidebar from "@/components/layout/Sidebar";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        {/* No ml-* needed: the Sidebar component renders a flex spacer div
            that matches its width, so the main content shifts automatically
            when the sidebar collapses. */}
        <main className="flex-1 p-6 bg-[#fafafa]">{children}</main>
      </div>
    </SessionProvider>
  );
}
