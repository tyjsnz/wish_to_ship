import "dotenv/config";

import { disconnectPrisma, getPrismaClient } from "../lib/db/prisma";

async function main() {
  await getPrismaClient().$queryRaw`SELECT 1`;
  // M1 intentionally inserts no users, workspaces, or other domain data.
  // Seeds with real records are added only by the milestone that owns them and
  // must remain repeatable.
  process.stdout.write(
    "Seed complete: M1 inserts no domain rows; database connectivity is OK.\n",
  );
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
