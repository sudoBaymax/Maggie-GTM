import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { verifySync } from "otplib";
import type { Provider } from "next-auth/providers";

const ALLOWED_DOMAIN = "magnihq.com";
const ADMIN_EMAIL = "joe@magnihq.com";

function isAllowedEmail(email: string): boolean {
  return email.endsWith(`@${ALLOWED_DOMAIN}`);
}

function getRoleForEmail(email: string): "ADMIN" | "VIEWER" {
  return email === ADMIN_EMAIL ? "ADMIN" : "VIEWER";
}

// Only add Google provider if credentials are configured
const providers: Provider[] = [];

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          scope:
            "openid email profile https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.modify",
          access_type: "offline",
          prompt: "consent",
        },
      },
    })
  );
}

providers.push(
  Credentials({
    name: "credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
      mfaCode: { label: "MFA Code", type: "text" },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) return null;

      const email = credentials.email as string;
      if (!isAllowedEmail(email)) return null;

      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (!user || !user.hashedPassword) return null;

      const isValid = await bcrypt.compare(
        credentials.password as string,
        user.hashedPassword
      );
      if (!isValid) return null;

      // MFA check
      if (user.mfaEnabled && user.mfaSecret) {
        if (!credentials.mfaCode) {
          throw new Error("MFA_REQUIRED");
        }
        const isValidToken = verifySync({
          token: credentials.mfaCode as string,
          secret: user.mfaSecret,
        });
        if (!isValidToken) {
          throw new Error("INVALID_MFA");
        }
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
      };
    },
  })
);

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  secret: process.env.NEXTAUTH_SECRET || "dev-secret-change-in-production",
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers,
  events: {
    async signIn({ user, account }) {
      // Store Gmail tokens after the user is fully created in DB
      if (account?.provider === "google" && user.id && user.email) {
        try {
          const role = getRoleForEmail(user.email);
          await prisma.user.update({
            where: { id: user.id },
            data: { role },
          });

          const connectionData = {
            email: user.email,
            accessToken: account.access_token!,
            refreshToken: account.refresh_token!,
            expiresAt: new Date(account.expires_at! * 1000),
            scopes: (account.scope || "").split(" "),
          };

          await prisma.gmailConnection.upsert({
            where: { userId: user.id },
            update: connectionData,
            create: { userId: user.id, ...connectionData },
          });
        } catch (error) {
          console.error("Failed to store Gmail connection:", error);
        }
      }
    },
  },
  callbacks: {
    async signIn({ user }) {
      // Block non-magnihq.com emails
      if (!user.email || !isAllowedEmail(user.email)) {
        return false;
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user) {
        // Wait briefly for the adapter to finish creating the user on first sign-in
        let dbUser = await prisma.user.findUnique({
          where: { id: user.id! },
          select: { role: true, mfaEnabled: true },
        });

        if (!dbUser && user.email) {
          // First sign-in: user was just created by adapter, look up by email
          dbUser = await prisma.user.findUnique({
            where: { email: user.email },
            select: { role: true, mfaEnabled: true },
          });
        }

        token.role = dbUser?.role || getRoleForEmail(user.email || "");
        token.mfaEnabled = dbUser?.mfaEnabled || false;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub!;
        Object.assign(session.user, { role: token.role, mfaEnabled: token.mfaEnabled });
      }
      return session;
    },
  },
});
