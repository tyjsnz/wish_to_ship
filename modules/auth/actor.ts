import { AppError } from "@/lib/http/errors";
import { auth } from "@/lib/auth/config";
import { getPrismaClient } from "@/lib/db/prisma";
import type { Actor } from "@/modules/auth/types";

/**
 * Resolve the current actor from the Auth.js database session and the local
 * application profile. A missing/expired session or deleted profile fails
 * closed; browser-supplied ids, roles, or emails are never consulted.
 */
export async function getActor(): Promise<Actor | null> {
  const session = await auth();
  const authSubject = session?.user?.id;
  if (!authSubject) {
    return null;
  }

  const user = await getPrismaClient().appUser.findUnique({
    where: { authSubject },
    select: {
      id: true,
      authSubject: true,
      email: true,
      displayName: true,
      isPlatformModerator: true,
      deletedAt: true,
    },
  });

  if (!user || user.deletedAt) {
    return null;
  }

  return {
    id: user.id,
    authSubject: user.authSubject,
    email: user.email,
    displayName: user.displayName,
    isPlatformModerator: user.isPlatformModerator,
  };
}

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) {
    throw new AppError({
      code: "AUTHENTICATION_REQUIRED",
      status: 401,
      message: "请先登录后再继续。",
    });
  }
  return actor;
}
