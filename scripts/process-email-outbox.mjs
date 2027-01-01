import "dotenv/config";

// 2027-01-01 M6 (ADR-0008 §1.1): trigger one email outbox batch through the
// token-protected internal route. Suitable for cron / Task Scheduler.

const baseUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(
  /\/+$/,
  "",
);
const token = process.env.EMAIL_WORKER_TOKEN?.trim();
if (!token) {
  console.error(
    "EMAIL_WORKER_TOKEN is required to run the email outbox worker.",
  );
  process.exit(1);
}

try {
  const response = await fetch(`${baseUrl}/api/internal/email-outbox/process`, {
    method: "POST",
    headers: { "x-worker-token": token },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error(
      `Email outbox worker failed: HTTP ${response.status} (${payload?.error?.code ?? "UNKNOWN"})`,
    );
    process.exit(1);
  }
  console.log(JSON.stringify(payload));
} catch (error) {
  console.error(
    `Email outbox worker request failed: ${error instanceof Error ? error.name : "UnknownError"}`,
  );
  process.exit(1);
}
