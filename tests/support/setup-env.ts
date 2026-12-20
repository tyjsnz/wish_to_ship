import path from "node:path";

import { config } from "dotenv";

config({ path: path.resolve(process.cwd(), ".env"), quiet: true });

process.env.APP_URL ??= "http://localhost:3000";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "Integration tests need DATABASE_URL. Copy .env.example to .env and start PostgreSQL.",
  );
}
