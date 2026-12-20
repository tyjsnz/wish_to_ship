import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export interface CapturedEmail {
  id: string;
  kind: "auth_magic_link" | "workspace_invitation";
  to: string;
  subject: string;
  text: string;
  createdAt: string;
  metadata?: Record<string, string | null>;
}

function captureDirectory(): string {
  return path.resolve(
    process.env.EMAIL_CAPTURE_DIR ?? path.join(".tmp", "mail"),
  );
}

async function readCapturedEmails(): Promise<CapturedEmail[]> {
  let files: string[];
  try {
    files = await readdir(captureDirectory());
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return [];
    }
    throw error;
  }

  const messages: CapturedEmail[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) {
      continue;
    }
    try {
      messages.push(
        JSON.parse(
          await readFile(path.join(captureDirectory(), file), "utf8"),
        ) as CapturedEmail,
      );
    } catch {
      // A concurrently removed/rewritten capture is retried on the next poll.
    }
  }
  return messages.sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
}

export async function capturedEmailIds(): Promise<Set<string>> {
  return new Set((await readCapturedEmails()).map((message) => message.id));
}

export async function waitForCapturedEmail({
  kind,
  to,
  exclude,
  timeoutMs = 15_000,
}: {
  kind: CapturedEmail["kind"];
  to: string;
  exclude?: ReadonlySet<string>;
  timeoutMs?: number;
}): Promise<CapturedEmail> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const match = (await readCapturedEmails()).find(
      (message) =>
        message.kind === kind && message.to === to && !exclude?.has(message.id),
    );
    if (match) {
      return match;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for a captured ${kind} email.`);
}

export function extractMagicLink(message: CapturedEmail): string {
  const match = message.text.match(
    /https?:\/\/[^\s]+\/api\/auth\/callback\/[^\s]+/,
  );
  if (!match?.[0]) {
    throw new Error("Magic link was not found in the captured email.");
  }
  return match[0];
}

export function extractInvitationLink(message: CapturedEmail): string {
  const match = message.text.match(
    /https?:\/\/[^\s]+\/invitations\/[A-Za-z0-9_-]{43}/,
  );
  if (!match?.[0]) {
    throw new Error("Invitation link was not found in the captured email.");
  }
  return match[0];
}
