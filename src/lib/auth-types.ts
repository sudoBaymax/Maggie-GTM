import { UserRole } from "@/generated/prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      image?: string;
      role: UserRole;
      mfaEnabled: boolean;
    };
  }
}

declare module "next-auth" {
  interface JWT {
    role: UserRole;
    mfaEnabled: boolean;
  }
}
