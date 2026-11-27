import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { getMaggieEmails, deleteEmail, createDraft } from "@/lib/gmail";
import { z } from "zod";

/**
 * GET /api/emails/inbox - Fetch Maggie-labeled campaign emails only
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const pageToken = searchParams.get("pageToken") || undefined;
  const q = searchParams.get("q") || undefined;
  const maxResults = parseInt(searchParams.get("maxResults") || "50");

  try {
    const result = await getMaggieEmails(session.user.id, {
      maxResults,
      pageToken,
      q,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "Gmail not connected for this user") {
      return NextResponse.json(
        { error: "Gmail not connected", connected: false },
        { status: 400 }
      );
    }
    console.error("Inbox fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch inbox" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/emails/inbox - Delete a Maggie campaign email
 */
export async function DELETE(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  const { messageId } = await request.json();
  if (!messageId) {
    return NextResponse.json(
      { error: "messageId is required" },
      { status: 400 }
    );
  }

  try {
    await deleteEmail(session.user.id, messageId);
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message.includes("not a Maggie campaign email")) {
      return NextResponse.json(
        { error: "Cannot delete non-campaign emails" },
        { status: 403 }
      );
    }
    console.error("Delete email error:", error);
    return NextResponse.json(
      { error: "Failed to delete email" },
      { status: 500 }
    );
  }
}

const draftSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

/**
 * POST /api/emails/inbox - Create a draft
 */
export async function POST(request: NextRequest) {
  const { session, error: authError } = await requireAdmin();
  if (authError) return authError;

  try {
    const body = await request.json();
    const data = draftSchema.parse(body);

    const result = await createDraft(
      session.user.id,
      data.to,
      data.subject,
      data.body
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Create draft error:", error);
    return NextResponse.json(
      { error: "Failed to create draft" },
      { status: 500 }
    );
  }
}
