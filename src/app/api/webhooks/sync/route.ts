import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const syncWebhookSchema = z.object({
  id: z.string().min(1, "Job ID is required"),
  status: z.enum(["completed", "failed"]),
  output: z
    .array(
      z.object({
        url: z.string().url(),
      })
    )
    .optional(),
  error: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const data = syncWebhookSchema.parse(body);

    // Verify by checking the job ID exists in DB
    const video = await prisma.leadVideo.findFirst({
      where: { syncJobId: data.id },
    });

    if (!video) {
      return NextResponse.json(
        { error: "Unknown job ID" },
        { status: 404 }
      );
    }

    if (data.status === "completed") {
      const outputUrl = data.output?.[0]?.url;
      if (!outputUrl) {
        return NextResponse.json(
          { error: "Completed status but no output URL provided" },
          { status: 400 }
        );
      }

      await prisma.leadVideo.update({
        where: { id: video.id },
        data: {
          outputUrl,
          status: "CHECKING",
        },
      });

      return NextResponse.json({ received: true, status: "CHECKING" });
    }

    if (data.status === "failed") {
      await prisma.leadVideo.update({
        where: { id: video.id },
        data: {
          status: "FAILED",
          errorMessage: data.error || "Sync job failed without error details",
        },
      });

      return NextResponse.json({ received: true, status: "FAILED" });
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid webhook payload", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Sync webhook error:", error);
    return NextResponse.json(
      { error: "Failed to process webhook" },
      { status: 500 }
    );
  }
}
