import { PrismaPg } from "@prisma/adapter-pg";

import { getServerEnv } from "@/lib/config/env";
import { PrismaClient } from "@/lib/generated/prisma/client";

type PrismaClientInstance = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as typeof globalThis & {
  __wishToShipPrisma?: PrismaClientInstance;
};

function createPrismaClient() {
  const databaseUrl = new URL(getServerEnv().DATABASE_URL);
  const schema = databaseUrl.searchParams.get("schema") ?? undefined;

  // `schema` is a Prisma query parameter rather than a libpq startup option.
  databaseUrl.searchParams.delete("schema");

  const adapter = new PrismaPg(
    {
      connectionString: databaseUrl.toString(),
      connectionTimeoutMillis: 5_000,
    },
    { schema },
  );

  return new PrismaClient({ adapter });
}

export function getPrismaClient(): PrismaClientInstance {
  if (!globalForPrisma.__wishToShipPrisma) {
    globalForPrisma.__wishToShipPrisma = createPrismaClient();
  }
  return globalForPrisma.__wishToShipPrisma;
}

export async function disconnectPrisma(): Promise<void> {
  const client = globalForPrisma.__wishToShipPrisma;
  if (client) {
    await client.$disconnect();
    delete globalForPrisma.__wishToShipPrisma;
  }
}
