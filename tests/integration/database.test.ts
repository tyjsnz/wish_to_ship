import { afterAll, describe, expect, it } from "vitest";

import { checkDatabase } from "@/lib/db/health";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";

afterAll(async () => {
  await disconnectPrisma();
});

describe("PostgreSQL integration", () => {
  it("executes a real query through the Prisma pg adapter", async () => {
    const rows = await getPrismaClient().$queryRaw<
      Array<{ result: number }>
    >`SELECT 1::int AS result`;

    expect(rows[0]?.result).toBe(1);
  });

  it("reports a healthy database check", async () => {
    await expect(checkDatabase()).resolves.toBeUndefined();
  });

  it("has applied the baseline migration", async () => {
    const rows = await getPrismaClient().$queryRaw<
      Array<{ extname: string }>
    >`SELECT extname FROM pg_extension WHERE extname = 'pgcrypto'`;

    expect(rows.some((row) => row.extname === "pgcrypto")).toBe(true);
  });
});
