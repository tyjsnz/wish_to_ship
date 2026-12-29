import "dotenv/config";

import { disconnectPrisma, getPrismaClient } from "../lib/db/prisma";
import { WISH_CATEGORY_CATALOG } from "../modules/wish/constants";

async function main() {
  const prisma = getPrismaClient();
  await prisma.$queryRaw`SELECT 1`;

  // 2026-12-30 M2 (C-13): idempotently upsert the controlled category dictionary only.
  // Never insert users, workspaces, or wishes.
  for (const category of WISH_CATEGORY_CATALOG) {
    await prisma.wishCategory.upsert({
      where: { key: category.key },
      update: {
        label: category.label,
        sortOrder: category.sortOrder,
        isActive: true,
      },
      create: {
        key: category.key,
        label: category.label,
        sortOrder: category.sortOrder,
        isActive: true,
      },
    });
  }

  process.stdout.write(
    `Seed complete: ${WISH_CATEGORY_CATALOG.length} reference wish categories upserted; no user/workspace/wish rows inserted.\n`,
  );
}

main()
  .catch(() => {
    process.stderr.write("Seed failed while seeding wish categories.\n");
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
