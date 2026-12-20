import { describe, expect, it } from "vitest";

import { getServerEnv } from "@/lib/config/env";

const validEnv = {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
  AUTH_SECRET: "test-only-auth-secret-with-at-least-32-characters",
  DATABASE_URL:
    "postgresql://wishship:wishship_dev_password@localhost:5432/wishship?schema=public",
};

describe("getServerEnv", () => {
  it("accepts local application and PostgreSQL URLs", () => {
    expect(getServerEnv(validEnv)).toEqual(validEnv);
  });

  it("requires a database URL without echoing its value", () => {
    const withoutDatabase = { ...validEnv, DATABASE_URL: undefined };

    expect(() => getServerEnv(withoutDatabase)).toThrow(/DATABASE_URL/);
  });

  it("rejects a non-PostgreSQL URL without echoing credentials", () => {
    const candidate = "mysql://admin:top-secret-password@database.example/app";

    expect(() =>
      getServerEnv({ ...validEnv, DATABASE_URL: candidate }),
    ).toThrow(/DATABASE_URL/);
    try {
      getServerEnv({ ...validEnv, DATABASE_URL: candidate });
    } catch (error) {
      expect(String(error)).not.toContain("top-secret-password");
    }
  });

  it("rejects non-http application URLs", () => {
    expect(() =>
      getServerEnv({ ...validEnv, APP_URL: "javascript:alert(1)" }),
    ).toThrow(/APP_URL/);
  });

  it("requires an auth secret from M1 onward", () => {
    expect(() => getServerEnv({ ...validEnv, AUTH_SECRET: undefined })).toThrow(
      /AUTH_SECRET/,
    );
  });

  it("rejects a short auth secret without echoing it", () => {
    const candidate = "short-secret-value";
    expect(() => getServerEnv({ ...validEnv, AUTH_SECRET: candidate })).toThrow(
      /AUTH_SECRET/,
    );
    try {
      getServerEnv({ ...validEnv, AUTH_SECRET: candidate });
    } catch (error) {
      expect(String(error)).not.toContain(candidate);
    }
  });

  it("rejects the template placeholder secret in production", () => {
    expect(() =>
      getServerEnv({
        ...validEnv,
        NODE_ENV: "production",
        AUTH_SECRET: "replace-with-a-random-value-at-least-32-characters",
      }),
    ).toThrow(/AUTH_SECRET/);
  });

  it("treats empty optional email settings as unset", () => {
    const env = getServerEnv({
      ...validEnv,
      EMAIL_PROVIDER: "",
      EMAIL_CAPTURE_DIR: " ",
    });
    expect(env.EMAIL_PROVIDER).toBeUndefined();
    expect(env.EMAIL_CAPTURE_DIR).toBeUndefined();
  });
});
