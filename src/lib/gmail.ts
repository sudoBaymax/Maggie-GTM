import { google } from "googleapis";
import { prisma } from "@/lib/prisma";

// Gmail label used to tag all Maggie campaign emails
const MAGGIE_LABEL = "Maggie-GTM";

/**
 * Get an authenticated Gmail client for a specific user.
 * Automatically refreshes tokens when expired.
 */
export async function getGmailClient(userId: string) {
  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
  });

  if (!connection) {
    throw new Error("Gmail not connected for this user");
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.APP_URL}/api/auth/callback/google`
  );

  oauth2Client.setCredentials({
    access_token: connection.accessToken,
    refresh_token: connection.refreshToken,
    expiry_date: connection.expiresAt.getTime(),
  });

  // Auto-refresh expired tokens
  oauth2Client.on("tokens", async (tokens) => {
    await prisma.gmailConnection.update({
      where: { userId },
      data: {
        accessToken: tokens.access_token!,
        ...(tokens.refresh_token && { refreshToken: tokens.refresh_token }),
        ...(tokens.expiry_date && {
          expiresAt: new Date(tokens.expiry_date),
        }),
      },
    });
  });

  return google.gmail({ version: "v1", auth: oauth2Client });
}

/**
 * Ensure the Maggie-GTM label exists in the user's Gmail.
 * Returns the label ID.
 */
export async function ensureMaggieLabel(userId: string): Promise<string> {
  const gmail = await getGmailClient(userId);

  // Check if label already exists
  const labelsRes = await gmail.users.labels.list({ userId: "me" });
  const existing = labelsRes.data.labels?.find(
    (l) => l.name === MAGGIE_LABEL
  );
  if (existing?.id) return existing.id;

  // Create label
  const created = await gmail.users.labels.create({
    userId: "me",
    requestBody: {
      name: MAGGIE_LABEL,
      labelListVisibility: "labelShow",
      messageListVisibility: "show",
    },
  });

  return created.data.id!;
}

/**
 * Send an email via Gmail on behalf of a user.
 * Tags it with the Maggie-GTM label for tracking.
 * Returns the Gmail message ID.
 */
export async function sendEmail(
  userId: string,
  to: string,
  subject: string,
  htmlBody: string
): Promise<{ messageId: string; threadId: string }> {
  const gmail = await getGmailClient(userId);
  const labelId = await ensureMaggieLabel(userId);

  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
  });

  // Build RFC 2822 email
  const emailLines = [
    `From: ${connection!.email}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    htmlBody,
  ];

  const rawEmail = Buffer.from(emailLines.join("\r\n"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const sent = await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw: rawEmail },
  });

  // Apply Maggie label to the sent message
  if (sent.data.id) {
    await gmail.users.messages.modify({
      userId: "me",
      id: sent.data.id,
      requestBody: { addLabelIds: [labelId] },
    });
  }

  return {
    messageId: sent.data.id!,
    threadId: sent.data.threadId!,
  };
}

/**
 * Fetch only Maggie-labeled emails from a user's Gmail.
 * This is the core security feature: we ONLY access campaign emails.
 */
export async function getMaggieEmails(
  userId: string,
  options: {
    maxResults?: number;
    pageToken?: string;
    q?: string;
  } = {}
) {
  const gmail = await getGmailClient(userId);
  await ensureMaggieLabel(userId);

  const query = options.q
    ? `label:${MAGGIE_LABEL} ${options.q}`
    : `label:${MAGGIE_LABEL}`;

  const listRes = await gmail.users.messages.list({
    userId: "me",
    q: query,
    maxResults: options.maxResults || 50,
    pageToken: options.pageToken,
  });

  if (!listRes.data.messages) {
    return { messages: [], nextPageToken: null };
  }

  // Fetch full message details
  const messages = await Promise.all(
    listRes.data.messages.map(async (msg) => {
      const full = await gmail.users.messages.get({
        userId: "me",
        id: msg.id!,
        format: "full",
      });

      const headers = full.data.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())
          ?.value || "";

      return {
        id: full.data.id!,
        threadId: full.data.threadId!,
        from: getHeader("From"),
        to: getHeader("To"),
        subject: getHeader("Subject"),
        date: getHeader("Date"),
        snippet: full.data.snippet || "",
        labelIds: full.data.labelIds || [],
        isRead: !full.data.labelIds?.includes("UNREAD"),
      };
    })
  );

  return {
    messages,
    nextPageToken: listRes.data.nextPageToken || null,
  };
}

/**
 * Reply to a Maggie-labeled email thread.
 */
export async function replyToEmail(
  userId: string,
  threadId: string,
  to: string,
  subject: string,
  htmlBody: string
): Promise<{ messageId: string }> {
  const gmail = await getGmailClient(userId);
  const labelId = await ensureMaggieLabel(userId);

  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
  });

  const emailLines = [
    `From: ${connection!.email}`,
    `To: ${to}`,
    `Subject: Re: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    htmlBody,
  ];

  const rawEmail = Buffer.from(emailLines.join("\r\n"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const sent = await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw: rawEmail, threadId },
  });

  if (sent.data.id) {
    await gmail.users.messages.modify({
      userId: "me",
      id: sent.data.id,
      requestBody: { addLabelIds: [labelId] },
    });
  }

  return { messageId: sent.data.id! };
}

/**
 * Delete a Maggie-labeled email (move to trash).
 * Only allows deleting emails that have the Maggie label.
 */
export async function deleteEmail(
  userId: string,
  messageId: string
): Promise<void> {
  const gmail = await getGmailClient(userId);
  const labelId = await ensureMaggieLabel(userId);

  // Verify the message has the Maggie label before deleting
  const msg = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "minimal",
  });

  if (!msg.data.labelIds?.includes(labelId)) {
    throw new Error("Cannot delete: email is not a Maggie campaign email");
  }

  await gmail.users.messages.trash({
    userId: "me",
    id: messageId,
  });
}

/**
 * Create a draft in Gmail with Maggie label.
 */
export async function createDraft(
  userId: string,
  to: string,
  subject: string,
  htmlBody: string
): Promise<{ draftId: string; messageId: string }> {
  const gmail = await getGmailClient(userId);

  const connection = await prisma.gmailConnection.findUnique({
    where: { userId },
  });

  const emailLines = [
    `From: ${connection!.email}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    htmlBody,
  ];

  const rawEmail = Buffer.from(emailLines.join("\r\n"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const draft = await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: { raw: rawEmail },
    },
  });

  // Label the draft message
  const labelId = await ensureMaggieLabel(userId);
  if (draft.data.message?.id) {
    await gmail.users.messages.modify({
      userId: "me",
      id: draft.data.message.id,
      requestBody: { addLabelIds: [labelId] },
    });
  }

  const messageId = draft.data.message?.id;
  if (!messageId) {
    throw new Error("Draft created but no message ID returned");
  }

  return {
    draftId: draft.data.id!,
    messageId,
  };
}
