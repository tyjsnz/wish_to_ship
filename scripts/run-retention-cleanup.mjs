import "dotenv/config";

// 2027-01-01 C-14 (ADR-0009 §1.5): trigger one retention cleanup pass through
// the token-protected internal route. Suitable for cron / Task Scheduler.

const baseUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(
  /\/+$/,
  "",
);
const token = process.env.EMAIL_WORKER_TOKEN?.trim();
if (!token) {
  console.error("EMAIL_WORKER_TOKEN is required to run the retention cleanup.");
  process.exit(1);
}

try {
  const response = await fetch(`${baseUrl}/api/internal/retention/cleanup`, {
    method: "POST",
    headers: { "x-worker-token": token },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error(
      `Retention cleanup failed: HTTP ${response.status} (${payload?.error?.code ?? "UNKNOWN"})`,
    );
    process.exit(1);
  }
  console.log(JSON.stringify(payload));
} catch (error) {
  console.error(
    `Retention cleanup request failed: ${error instanceof Error ? error.name : "UnknownError"}`,
  );
  process.exit(1);
}
