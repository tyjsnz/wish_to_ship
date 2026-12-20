import { describe, expect, it } from "vitest";

import { getServerEnv } from "@/lib/config/env";

const validEnv = {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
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

  it("allows an omitted auth secret until M1 requires it", () => {
    expect(getServerEnv(validEnv).AUTH_SECRET).toBeUndefined();
  });
});
