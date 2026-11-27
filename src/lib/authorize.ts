import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

/**
 * Check if the current user is authenticated and return their session.
 * Returns null + 401 response if not authenticated.
 */
export async function requireAuth() {
  const session = await auth();
  if (!session?.user) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session, error: null };
}

/**
 * Check if the current user has ADMIN role (joe@magnihq.com).
 * Returns null + 403 response if not admin.
 * Non-admin users can only VIEW data, not modify it.
 */
export async function requireAdmin() {
  const { session, error } = await requireAuth();
  if (error) return { session: null, error };

  const role = (session!.user as Record<string, unknown>).role;
  if (role !== "ADMIN") {
    return {
      session: null,
      error: NextResponse.json(
        { error: "Admin access required. Only joe@magnihq.com can perform this action." },
        { status: 403 }
      ),
    };
  }
  return { session, error: null };
}
