import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/leads/upload — Upload a CSV lead list
 * Expects CSV with headers: email, firstName, lastName, company, title, linkedinUrl, phone
 */
export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const campaignId = formData.get("campaignId") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const text = await file.text();
    const lines = text.split("\n").filter((l) => l.trim());

    if (lines.length < 2) {
      return NextResponse.json({ error: "CSV must have headers and at least one row" }, { status: 400 });
    }

    // Parse headers
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/['"]/g, ""));

    const emailIdx = headers.findIndex((h) => h === "email" || h === "e-mail" || h === "email address");
    if (emailIdx === -1) {
      return NextResponse.json({ error: "CSV must have an 'email' column" }, { status: 400 });
    }

    const fieldMap: Record<string, string> = {
      firstname: "firstName",
      first_name: "firstName",
      "first name": "firstName",
      lastname: "lastName",
      last_name: "lastName",
      "last name": "lastName",
      company: "company",
      "company name": "company",
      organization: "company",
      title: "title",
      "job title": "title",
      jobtitle: "title",
      position: "title",
      linkedin: "linkedinUrl",
      linkedinurl: "linkedinUrl",
      "linkedin url": "linkedinUrl",
      phone: "phone",
      "phone number": "phone",
    };

    // Map header indices to field names
    const colMap: Record<number, string> = {};
    headers.forEach((h, i) => {
      if (i === emailIdx) return;
      const mapped = fieldMap[h];
      if (mapped) colMap[i] = mapped;
    });

    // Parse rows
    const created: string[] = [];
    const skipped: { email: string; reason: string }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCSVLine(lines[i]);
      const email = cols[emailIdx]?.trim().replace(/['"]/g, "");

      if (!email || !email.includes("@")) {
        skipped.push({ email: email || `row ${i + 1}`, reason: "Invalid email" });
        continue;
      }

      // Check duplicate
      const existing = await prisma.lead.findFirst({ where: { email } });
      if (existing) {
        skipped.push({ email, reason: "Already exists" });
        continue;
      }

      const data: Record<string, string> = { email };
      for (const [idx, field] of Object.entries(colMap)) {
        const val = cols[parseInt(idx)]?.trim().replace(/['"]/g, "");
        if (val) data[field] = val;
      }

      const lead = await prisma.lead.create({
        data: {
          email: data.email,
          firstName: data.firstName || null,
          lastName: data.lastName || null,
          company: data.company || null,
          title: data.title || null,
          linkedinUrl: data.linkedinUrl || null,
          phone: data.phone || null,
          source: "IMPORT",
          createdById: session!.user.id,
        },
      });

      created.push(lead.id);
    }

    // If a campaign was specified, we'll use this list later during execution
    return NextResponse.json({
      imported: created.length,
      skipped: skipped.length,
      skippedDetails: skipped.slice(0, 20),
      leadIds: created,
      campaignId: campaignId || null,
    });
  } catch (err) {
    console.error("Lead upload error:", err);
    return NextResponse.json({ error: "Failed to process CSV" }, { status: 500 });
  }
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}
