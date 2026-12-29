import { describe, expect, it } from "vitest";

import { AppError } from "@/lib/http/errors";
import { parseInput } from "@/lib/http/validation";
import {
  escapeLikePatternToken,
  extractSearchTokens,
} from "@/modules/wish/application/wish-queries";
import { parseIdempotencyKeyHeader } from "@/modules/wish/application/wish-service";
import {
  hasExplicitPublicConsent,
  searchParamsToObject,
} from "@/modules/wish/validation";
import { assertPublicConsent } from "@/modules/wish/application/wish-service";
import {
  privateWishQuerySchema,
  publicWishQuerySchema,
  wishCreateSchema,
  wishUpdateSchema,
  wishVisibilityInputSchema,
} from "@/modules/wish/validation";

// 2026-12-30 M2: validation boundary tests (C-01, C-07, C-12).

const validBase = {
  title: "自动整理每周发票文件",
  problemStatement: "我们每周都要手动下载并分类几百张发票，耗时且容易漏单。",
  targetUser: "小型电商团队的财务运营人员",
  usageScenario: "每周五下午集中处理本周收到的电子发票并归档到云盘目录。",
  occurrenceFrequency: "weekly" as const,
  currentSolution: "目前没有解决办法",
  visibility: "private" as const,
};

function expectValidationError(
  fn: () => unknown,
  expectedFields?: string[],
): AppError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.status).toBe(400);
    expect(appError.code).toBe("VALIDATION_ERROR");
    const fields = appError.details?.fields as
      Record<string, string[]> | undefined;
    expect(fields).toBeTruthy();
    for (const field of expectedFields ?? []) {
      expect(fields?.[field]?.length).toBeGreaterThan(0);
    }
    return appError;
  }
  throw new Error("Expected validation to fail");
}

describe("wish validation (M2)", () => {
  it("accepts minimal valid private/public creation input and trims text", () => {
    const privateResult = parseInput(wishCreateSchema, {
      ...validBase,
      title: `  ${validBase.title}  `,
      tags: ["自动化", " 自动化 ", "发票"],
    });
    expect(privateResult.title).toBe(validBase.title);
    expect(privateResult.tags).toEqual(["自动化", "发票"]);
    expect(privateResult.expectedOutcome).toBeNull();

    const publicResult = parseInput(wishCreateSchema, {
      ...validBase,
      visibility: "public",
      confirmPublicConsent: true,
    });
    expect(publicResult.visibility).toBe("public");
  });

  it("enforces required fields and length bounds including currentSolution (C-01)", () => {
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          currentSolution: "",
        }),
      ["currentSolution"],
    );
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          currentSolution: "无",
        }),
      ["currentSolution"],
    );
    expectValidationError(() => {
      const missing: Record<string, unknown> = { ...validBase };
      delete missing.currentSolution;
      parseInput(wishCreateSchema, missing);
    }, ["currentSolution"]);
    expectValidationError(
      () => parseInput(wishCreateSchema, { ...validBase, title: "四个字符" }),
      ["title"],
    );
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          problemStatement: "太短了不够二十个字符的描述",
        }),
      ["problemStatement"],
    );
    expectValidationError(
      () => parseInput(wishCreateSchema, { ...validBase, targetUser: "甲" }),
      ["targetUser"],
    );
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          usageScenario: "每周",
        }),
      ["usageScenario"],
    );
  });

  it("rejects server-owned fields on create and update (strict)", () => {
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          status: "validated",
        }),
      ["status"],
    );
    expectValidationError(
      () => parseInput(wishUpdateSchema, { visibility: "public" }),
      ["visibility"],
    );
    expectValidationError(
      () => parseInput(wishUpdateSchema, { status: "validated" }),
      ["status"],
    );
    expectValidationError(
      () => parseInput(wishUpdateSchema, { workspaceSlug: "other-team" }),
      ["workspaceSlug"],
    );
    expectValidationError(
      () => parseInput(wishUpdateSchema, { ownerUserId: "spoofed" }),
      ["ownerUserId"],
    );
    expectValidationError(() => parseInput(wishUpdateSchema, {}));
    expectValidationError(
      () =>
        parseInput(wishUpdateSchema, {
          currentSolution: "   ",
        }),
      ["currentSolution"],
    );

    const ok = parseInput(wishUpdateSchema, {
      currentSolution: " 目前没有解决办法 ",
      categoryKey: null,
      expectedOutcome: "",
      tags: ["Dev", "dev", " 效率 "],
    });
    expect(ok).toEqual({
      currentSolution: "目前没有解决办法",
      categoryKey: null,
      expectedOutcome: null,
      tags: ["dev", "效率"],
    });
  });

  it("limits tag count and tag characters", () => {
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          tags: Array.from({ length: 11 }, (_, index) => `tag${index}`),
        }),
      ["tags"],
    );
    expectValidationError(
      () =>
        parseInput(wishCreateSchema, {
          ...validBase,
          tags: ["<script>alert(1)</script>"],
        }),
      ["tags"],
    );
  });

  it("enforces public consent rule via pure helper and assertPublicConsent", () => {
    expect(hasExplicitPublicConsent("public", undefined)).toBe(false);
    expect(hasExplicitPublicConsent("public", false)).toBe(false);
    expect(hasExplicitPublicConsent("public", true)).toBe(true);
    expect(hasExplicitPublicConsent("private", undefined)).toBe(true);

    expect(() => assertPublicConsent("public", false)).toThrowError(
      expect.objectContaining({
        status: 400,
        code: "PUBLIC_CONSENT_REQUIRED",
      }),
    );
    expect(() => assertPublicConsent("private", undefined)).not.toThrow();
  });

  it("validates public/private query schemas and never allows archived/draft public filter", () => {
    expect(
      parseInput(publicWishQuerySchema, {
        page: "2",
        limit: "10",
        q: "  发票  ",
      }),
    ).toMatchObject({ page: 2, limit: 10, sort: "newest", q: "发票" });
    expect(parseInput(publicWishQuerySchema, {}).limit).toBe(20);

    expectValidationError(() =>
      parseInput(publicWishQuerySchema, { status: "archived" }),
    );
    expectValidationError(() =>
      parseInput(publicWishQuerySchema, { status: "draft" }),
    );
    expectValidationError(() =>
      parseInput(publicWishQuerySchema, { limit: "51" }),
    );
    expectValidationError(() =>
      parseInput(publicWishQuerySchema, { page: "0" }),
    );
    expectValidationError(() =>
      parseInput(publicWishQuerySchema, { sort: "random" }),
    );
    expectValidationError(() =>
      parseInput(publicWishQuerySchema, { unknown: "x" }),
    );
    expect(parseInput(publicWishQuerySchema, { tag: " 发票 " }).tag).toBe(
      "发票",
    );
    expect(
      parseInput(privateWishQuerySchema, {
        visibility: "private",
        status: "archived",
      }),
    ).toMatchObject({ visibility: "private", status: "archived" });
  });

  it("normalizes empty select values from native GET filter forms", () => {
    const publicQuery = parseInput(
      publicWishQuerySchema,
      searchParamsToObject(
        new URLSearchParams(
          "q=%E5%8F%91%E7%A5%A8&category=automation&status=&tag=&sort=",
        ),
      ),
    );
    expect(publicQuery.status).toBeUndefined();
    expect(publicQuery.tag).toBeUndefined();
    expect(publicQuery.sort).toBe("newest");
    expect(publicQuery.category).toBe("automation");

    const privateQuery = parseInput(
      privateWishQuerySchema,
      searchParamsToObject(
        new URLSearchParams("workspaceSlug=&status=&visibility=&q=&sort="),
      ),
    );
    expect(privateQuery.status).toBeUndefined();
    expect(privateQuery.visibility).toBeUndefined();
    expect(privateQuery.sort).toBe("newest");
    expect(privateQuery.workspaceSlug).toBeUndefined();
  });

  it("validates visibility switch body strictly", () => {
    expect(
      parseInput(wishVisibilityInputSchema, {
        visibility: "public",
        confirmPublicConsent: true,
      }).visibility,
    ).toBe("public");
    expectValidationError(() =>
      parseInput(wishVisibilityInputSchema, {
        visibility: "public",
        status: "validated",
      }),
    );
  });

  it("validates and trims Idempotency-Key header without ever accepting empty strings", () => {
    expect(parseIdempotencyKeyHeader(null)).toBeNull();
    expect(parseIdempotencyKeyHeader(undefined)).toBeNull();
    expect(parseIdempotencyKeyHeader("  retry-abc-1  ")).toBe("retry-abc-1");
    for (const bad of ["", "   ", "x".repeat(129)]) {
      try {
        parseIdempotencyKeyHeader(bad);
        throw new Error("expected failure");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).status).toBe(400);
      }
    }
  });

  it("escapes LIKE wildcards and tokenizes multi-word search safely", () => {
    expect(escapeLikePatternToken("100%_\\")).toBe("100\\%\\_\\\\");
    expect(extractSearchTokens("发票  整理\n自动化 发票")).toEqual([
      "发票",
      "整理",
      "自动化",
    ]);
    expect(extractSearchTokens(undefined)).toEqual([]);
  });
});
