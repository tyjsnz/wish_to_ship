import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createEmailProvider } from "@/lib/providers/email";
import { LocalCaptureEmailProvider } from "@/lib/providers/email/local-capture";
import { ResendEmailProvider } from "@/lib/providers/email/resend";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("email provider boundary", () => {
  it("refuses file capture in production unless the test-only flag is explicit", () => {
    const productionEnv = {
      NODE_ENV: "production" as const,
      APP_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://wishship:test@localhost:5432/wishship",
      AUTH_SECRET: "test-only-secret-that-is-longer-than-thirty-two",
      EMAIL_PROVIDER: "file" as const,
      EMAIL_CAPTURE_DIR: ".tmp/mail",
    };

    expect(() => createEmailProvider(productionEnv)).toThrow(
      /ALLOW_LOCAL_EMAIL_CAPTURE/,
    );
    expect(
      createEmailProvider({
        ...productionEnv,
        ALLOW_LOCAL_EMAIL_CAPTURE: "true",
      }),
    ).toBeInstanceOf(LocalCaptureEmailProvider);
  });

  it("requires a real API key before choosing the Resend adapter", () => {
    expect(() =>
      createEmailProvider({
        NODE_ENV: "production",
        APP_URL: "http://localhost:3000",
        DATABASE_URL: "postgresql://wishship:test@localhost:5432/wishship",
        AUTH_SECRET: "test-only-secret-that-is-longer-than-thirty-two",
        EMAIL_PROVIDER: "resend",
      }),
    ).toThrow(/EMAIL_PROVIDER_API_KEY/);
  });

  it("captures a complete message atomically without printing it", async () => {
    await mkdir(path.join(process.cwd(), ".tmp"), { recursive: true });
    const directory = await mkdtemp(
      path.join(process.cwd(), ".tmp", "mail-unit-"),
    );
    temporaryDirectories.push(directory);
    const provider = new LocalCaptureEmailProvider(directory);

    await provider.send({
      kind: "workspace_invitation",
      to: "person@example.test",
      subject: "邀请",
      text: "打开 http://localhost:3000/invitations/example",
      metadata: { workspaceId: "workspace-1" },
    });

    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.json$/);
    const captured = JSON.parse(
      await readFile(path.join(directory, files[0]!), "utf8"),
    ) as {
      kind: string;
      to: string;
      metadata: { workspaceId: string };
      createdAt: string;
    };
    expect(captured.kind).toBe("workspace_invitation");
    expect(captured.to).toBe("person@example.test");
    expect(captured.metadata.workspaceId).toBe("workspace-1");
    expect(Number.isNaN(Date.parse(captured.createdAt))).toBe(false);
  });

  it("sends only the expected fields through the Resend adapter", async () => {
    const captured: { url?: URL; init?: RequestInit } = {};
    const provider = new ResendEmailProvider(
      "test-api-key",
      "Wish to Ship <no-reply@example.test>",
      async (input, init) => {
        captured.url = input;
        captured.init = init;
        return new Response(null, { status: 200 });
      },
    );

    await provider.send({
      kind: "auth_magic_link",
      to: "person@example.test",
      subject: "登录",
      text: "一次性链接",
      metadata: { internal: "not-for-provider" },
    });

    expect(captured.url?.toString()).toBe("https://api.resend.com/emails");
    expect(captured.init?.method).toBe("POST");
    const body = JSON.parse(String(captured.init?.body)) as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      from: "Wish to Ship <no-reply@example.test>",
      to: ["person@example.test"],
      subject: "登录",
      text: "一次性链接",
    });
    expect(body).not.toHaveProperty("metadata");
  });

  it("reports a safe provider error without echoing response content", async () => {
    const provider = new ResendEmailProvider(
      "test-api-key",
      "from@example.test",
      async () =>
        new Response("private-recipient@example.test and token-value", {
          status: 500,
        }),
    );

    await expect(
      provider.send({
        kind: "auth_magic_link",
        to: "person@example.test",
        subject: "登录",
        text: "一次性链接",
      }),
    ).rejects.toThrow("Email provider returned HTTP 500.");
    try {
      await provider.send({
        kind: "auth_magic_link",
        to: "person@example.test",
        subject: "登录",
        text: "一次性链接",
      });
    } catch (error) {
      expect(String(error)).not.toContain("private-recipient");
      expect(String(error)).not.toContain("token-value");
    }
  });
});
