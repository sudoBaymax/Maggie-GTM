"use client";

import { signOut, useSession } from "next-auth/react";
import { User, LogOut, Shield, Loader2 } from "lucide-react";

/** Map the DB role enum to a human-readable label. */
function roleLabel(role: string | undefined): string {
  switch (role) {
    case "ADMIN":
      return "Admin";
    case "MEMBER":
      return "Member";
    case "VIEWER":
      return "Viewer";
    default:
      return "Unknown";
  }
}

export default function SettingsPage() {
  const { data: session, status } = useSession();

  if (status === "loading") {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <Loader2 className="w-5 h-5 mx-auto mb-3 text-gray-300 animate-spin" />
        <p className="text-[13px] text-gray-400">Loading...</p>
      </div>
    );
  }

  if (!session?.user) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <p className="text-[13px] text-gray-400">
          Not signed in. Redirecting...
        </p>
      </div>
    );
  }

  const user = session.user;
  // The session type includes `role` via auth-types.ts module augmentation.
  // Cast to access it since useSession's default type may not include it.
  const userRole = (user as { role?: string }).role;

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-sm font-medium text-gray-900">Settings</h1>
        <p className="text-xs text-gray-400 mt-1">
          Your account information
        </p>
      </div>

      {/* Profile Section */}
      <section className="border-b border-gray-100 pb-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <User className="w-4 h-4 text-gray-400" />
          <h2 className="text-sm font-medium text-gray-900">Profile</h2>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">
              Full Name
            </label>
            <div className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] text-gray-900">
              {user.name || "Not set"}
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">
              Email Address
            </label>
            <div className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] text-gray-900">
              {user.email || "Not set"}
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Role</label>
            <div className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] text-gray-900">
              {roleLabel(userRole)}
            </div>
          </div>
        </div>

        <p className="text-xs text-gray-300 mt-3">
          Profile details are managed through Google sign-in.
        </p>
      </section>

      {/* Sign Out */}
      <section className="border-b border-gray-100 pb-6 mb-6">
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-2 px-4 py-2 rounded-md text-[13px] font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </section>

      {/* Coming Soon */}
      <section className="pb-6">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-gray-300" />
          <h2 className="text-sm font-medium text-gray-400">Coming Soon</h2>
        </div>
        <p className="text-xs text-gray-400 leading-relaxed">
          User management, multi-factor authentication, and send limits are not
          yet implemented. These features are planned and tracked in the
          engineering backlog.
        </p>
      </section>
    </div>
  );
}
