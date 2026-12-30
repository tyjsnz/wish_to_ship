#!/usr/bin/env node
// 2026-12-31: grant/revoke the platform-moderator flag for an existing account.
// Usage: pnpm moderator:grant <email> | pnpm moderator:revoke <email>
import "dotenv/config";
import pg from "pg";

const args = process.argv.slice(2);
const revoke = args.includes("--revoke");
const email = args.find((arg) => !arg.startsWith("--"));

if (!email) {
  console.error(
    "用法：pnpm moderator:grant <email>　或　pnpm moderator:revoke <email>",
  );
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("缺少 DATABASE_URL：请确认已配置 .env 或环境变量。");
  process.exit(1);
}

const client = new pg.Client({ connectionString });
try {
  await client.connect();
  const result = await client.query(
    `UPDATE app_users
        SET is_platform_moderator = $1,
            updated_at = now()
      WHERE lower(email) = lower($2)
  RETURNING id, email, display_name, is_platform_moderator`,
    [!revoke, email.trim()],
  );
  if (result.rowCount === 0) {
    console.error(
      `未找到邮箱为 ${email} 的账户。请先在该邮箱完成一次登录（魔法链接会创建账户），再执行本命令。`,
    );
    process.exitCode = 1;
  } else {
    const row = result.rows[0];
    console.log(
      row.is_platform_moderator
        ? `已将 ${row.email}（${row.display_name}）设为平台审核员。请重新登录或刷新页面生效。`
        : `已撤销 ${row.email}（${row.display_name}）的平台审核员权限。`,
    );
  }
} catch (error) {
  console.error("更新失败：", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
