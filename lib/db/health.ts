import { getPrismaClient } from "@/lib/db/prisma";

export async function checkDatabase(): Promise<void> {
  await getPrismaClient().$queryRaw`SELECT 1`;
}
