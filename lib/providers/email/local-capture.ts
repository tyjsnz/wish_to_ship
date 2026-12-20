import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import type { EmailMessage, EmailProvider } from "./types";

export interface CapturedEmail extends EmailMessage {
  id: string;
  createdAt: string;
}

/**
 * Development/test mail catcher. It writes complete messages under an ignored
 * directory and never prints recipients, links, or tokens to process output.
 */
export class LocalCaptureEmailProvider implements EmailProvider {
  constructor(private readonly directory: string) {}

  async send(message: EmailMessage): Promise<void> {
    const directory = path.resolve(this.directory);
    await mkdir(directory, { recursive: true });

    const id = `${Date.now()}-${randomUUID()}`;
    const record: CapturedEmail = {
      id,
      ...message,
      createdAt: new Date().toISOString(),
    };
    const finalPath = path.join(directory, `${id}.json`);
    const temporaryPath = path.join(directory, `${id}.tmp`);
    await writeFile(temporaryPath, JSON.stringify(record, null, 2), {
      encoding: "utf8",
      flag: "wx",
    });
    await rename(temporaryPath, finalPath);
  }
}
