import "dotenv/config";

import { disconnectPrisma, getPrismaClient } from "../lib/db/prisma";

async function main() {
  await getPrismaClient().$queryRaw`SELECT 1`;
  // M0 owns no domain data. Seeds with real users or market data are added by
  // the milestone that owns those entities and must remain repeatable.
  process.stdout.write("Seed complete: M0 has no domain rows to insert.\n");
}

main()
  .catch(() => {
    process.stderr.write(
      "Seed failed while checking the database connection.\n",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
