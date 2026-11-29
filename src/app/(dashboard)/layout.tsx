import SessionProvider from "@/components/layout/SessionProvider";
import Sidebar from "@/components/layout/Sidebar";
import MaggieChat from "@/components/MaggieChat";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 ml-56 p-6 bg-[#fafafa]">{children}</main>
        <MaggieChat />
      </div>
    </SessionProvider>
  );
}
