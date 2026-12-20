import { normalizeEmail } from "@/modules/auth/token";
import type { Actor } from "@/modules/auth/types";
import { getPrismaClient } from "@/lib/db/prisma";

type IdentityDatabase = Pick<ReturnType<typeof getPrismaClient>, "appUser">;

export interface AuthIdentityInput {
  id?: string | null;
  email?: string | null;
  name?: string | null;
  image?: string | null;
}

function displayNameFor(email: string, name?: string | null): string {
  const candidate = name?.trim();
  if (
    candidate &&
    candidate.length <= 80 &&
    normalizeEmail(candidate) !== email
  ) {
    return candidate;
  }
  const localPart = email.split("@")[0]?.slice(0, 80);
  return localPart || "新用户";
}

/**
 * Auth.js owns credentials and sessions. Product authorization reads this
 * profile, keyed by the immutable Auth.js user id, never by a client claim.
 */
export async function ensureAppUserForAuthUser(
  authUser: AuthIdentityInput,
  db: IdentityDatabase = getPrismaClient(),
): Promise<Actor> {
  if (!authUser.id) {
    throw new Error("Authenticated identity is missing an immutable subject.");
  }
  if (!authUser.email) {
    throw new Error("Authenticated identity is missing an email address.");
  }

  const email = normalizeEmail(authUser.email);
  const existing = await db.appUser.findUnique({
    where: { authSubject: authUser.id },
    select: { id: true, displayName: true, isPlatformModerator: true },
  });

  const user = existing
    ? await db.appUser.update({
        where: { authSubject: authUser.id },
        data: {
          email,
          ...(authUser.image ? { avatarUrl: authUser.image } : {}),
        },
        select: {
          id: true,
          authSubject: true,
          email: true,
          displayName: true,
          isPlatformModerator: true,
        },
      })
    : await db.appUser.create({
        data: {
          authSubject: authUser.id,
          email,
          displayName: displayNameFor(email, authUser.name),
          ...(authUser.image ? { avatarUrl: authUser.image } : {}),
        },
        select: {
          id: true,
          authSubject: true,
          email: true,
          displayName: true,
          isPlatformModerator: true,
        },
      });

  return user;
}
