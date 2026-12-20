import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth, { type NextAuthConfig, type NextAuthResult } from "next-auth";
import type { Adapter } from "next-auth/adapters";
import Nodemailer from "next-auth/providers/nodemailer";

import { getServerEnv } from "@/lib/config/env";
import { getPrismaClient } from "@/lib/db/prisma";
import { getEmailProvider, emailFrom } from "@/lib/providers/email";
import { ensureAppUserForAuthUser } from "@/modules/auth/identity";
import { normalizeEmail } from "@/modules/auth/token";

/**
 * Build configuration lazily so importing route modules during `next build`
 * does not require a live database or runtime secrets. The Docker builder
 * intentionally has neither; production values are validated on first request.
 */
function createAuthConfig(): NextAuthConfig {
  const serverEnv = getServerEnv();
  const authAdapter = PrismaAdapter(
    getPrismaClient() as unknown as Parameters<typeof PrismaAdapter>[0],
  ) as Adapter;

  return {
    adapter: authAdapter,
    secret: serverEnv.AUTH_SECRET,
    session: {
      strategy: "database",
      maxAge: 7 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
    },
    pages: {
      signIn: "/sign-in",
      verifyRequest: "/sign-in/check-email",
      error: "/sign-in",
    },
    providers: [
      Nodemailer({
        from: emailFrom(serverEnv),
        // The custom sender never opens SMTP; a server-shaped value is required
        // only by the provider factory. Delivery goes through EmailProvider
        // (local capture in development/tests, Resend in production).
        server: { host: "localhost", port: 25 },
        normalizeIdentifier: normalizeEmail,
        async sendVerificationRequest({ identifier, url, expires }) {
          const recipient = normalizeEmail(identifier);
          await getEmailProvider().send({
            kind: "auth_magic_link",
            to: recipient,
            subject: "登录 Wish to Ship",
            text: [
              "你好，",
              "请在浏览器中打开下面的链接完成 Wish to Ship 登录：",
              url,
              `登录链接将在 ${expires.toISOString()} 失效，且只能使用一次。`,
              "如果这不是你的操作，请忽略这封邮件。",
            ].join("\n\n"),
            metadata: { expiresAt: expires.toISOString() },
          });
        },
      }),
    ],
    callbacks: {
      async session({ session, user }) {
        if (session.user) {
          session.user.id = user.id;
          session.user.email = user.email;
          session.user.name = user.name;
          session.user.image = user.image;
        }
        return session;
      },
    },
    events: {
      async createUser({ user }) {
        await ensureAppUserForAuthUser(user);
      },
      async signIn({ user }) {
        await ensureAppUserForAuthUser(user);
      },
    },
  };
}

const authResult: NextAuthResult = NextAuth(() => createAuthConfig());

export const { handlers, auth, signIn, signOut } = authResult;
