import { randomUUID } from "node:crypto";

import { afterEach, afterAll, describe, expect, it, vi } from "vitest";

import { GET as categoriesRoute } from "@/app/api/v1/public/wish-categories/route";
import { GET as publicListRoute } from "@/app/api/v1/public/wishes/route";
import { GET as publicDetailRoute } from "@/app/api/v1/public/wishes/[slug]/route";
import {
  GET as privateListRoute,
  POST as createRoute,
} from "@/app/api/v1/wishes/route";
import {
  GET as privateDetailRoute,
  PATCH as updateRoute,
} from "@/app/api/v1/wishes/[wishId]/route";
import { POST as visibilityRoute } from "@/app/api/v1/wishes/[wishId]/visibility/route";
import { POST as archiveRoute } from "@/app/api/v1/wishes/[wishId]/archive/route";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
import {
  createWish,
  archiveWish,
} from "@/modules/wish/application/wish-service";
import type { Actor } from "@/modules/auth/types";
import { parseInput } from "@/lib/http/validation";
import { wishCreateSchema } from "@/modules/wish/validation";
import {
  IntegrationFixture,
  uniqueSlug,
  type TestIdentity,
} from "../support/integration-fixtures";

// 2026-12-30 M2: Route Handler contract tests backed by real PostgreSQL (AT-001/004/006/022/023/024/025).

const authState = vi.hoisted(() => ({
  actor: null as Actor | null,
}));

vi.mock("@/modules/auth/actor", async () => {
  const { AppError } = await import("@/lib/http/errors");
  return {
    getActor: async () => authState.actor,
    requireActor: async () => {
      if (!authState.actor) {
        throw new AppError({
          code: "AUTHENTICATION_REQUIRED",
          status: 401,
          message: "请先登录后再继续。",
        });
      }
      return authState.actor;
    },
  };
});

const fixture = new IntegrationFixture();
const BASE = "http://localhost:3000";

afterEach(async () => {
  authState.actor = null;
  await fixture.cleanup();
});

afterAll(async () => {
  await fixture.cleanup();
  await disconnectPrisma();
});

function apiRequest(
  pathname: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>;
    omitOrigin?: boolean;
  } = {},
): Request {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(method === "GET" ? {} : { "content-type": "application/json" }),
    ...options.headers,
  };
  if (!options.omitOrigin && method !== "GET") {
    headers.origin ??= BASE;
  }
  return new Request(new URL(pathname, BASE), {
    method,
    headers,
    ...(method === "GET" ? {} : { body: JSON.stringify(options.body ?? {}) }),
  });
}

interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: {
      fields?: Record<string, string[]>;
      retryAfterSeconds?: number;
    } & Record<string, unknown>;
  };
}

async function json<T = ErrorEnvelope>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function firstWord(title: string): string {
  return title.split(" ")[0] ?? title;
}

function buildInput(overrides: Record<string, unknown> = {}) {
  return parseInput(wishCreateSchema, {
    title: "自动整理发票的桌面小工具",
    problemStatement:
      "财务同事每天都要手动整理发票文件并按月份归档到不同文件夹中。",
    targetUser: "中小企业财务专员",
    usageScenario: "每天下班前把当天的发票扫描件拖入工具自动重命名归档。",
    occurrenceFrequency: "daily",
    currentSolution: "目前没有解决办法",
    visibility: "public",
    confirmPublicConsent: true,
    categoryKey: "file_processing",
    tags: ["发票", "自动化"],
    ...overrides,
  });
}

const SUMMARY_KEYS = [
  "publicRef",
  "slug",
  "title",
  "summary",
  "status",
  "categoryKey",
  "categoryLabel",
  "tags",
  "occurrenceFrequency",
  "createdAt",
  "updatedAt",
  "evidenceSummary",
].sort();

const PUBLIC_DETAIL_KEYS = [
  ...SUMMARY_KEYS,
  "problemStatement",
  "targetUser",
  "usageScenario",
  "currentSolution",
  "expectedOutcome",
  "impactDescription",
].sort();

// 2026-12-31 M3: WishPrivateDetail intentionally does NOT include evidenceSummary (26 keys).
const PRIVATE_DETAIL_KEYS = [
  ...PUBLIC_DETAIL_KEYS.filter((key) => key !== "evidenceSummary"),
  "id",
  "visibility",
  "ownerUserId",
  "workspaceId",
  "workspaceSlug",
  "workspaceName",
  "publicConsentAt",
  "archivedAt",
  "permissions",
].sort();

async function setupDiscoveryCorpus() {
  const owner = await fixture.identity("searchowner");
  const run = randomUUID().replace(/-/g, "").slice(0, 10);
  const marker = `标记${run}`;

  const publicA = (
    await createWish(owner.actor, {
      ...buildInput({
        title: `${marker} 自动整理发票与归档文件`,
        problemStatement: `我们的财务团队每天需要处理大量发票（批次 ${marker}），其中 100% 需要手动重命名，费时费力且经常出错。`,
        categoryKey: "file_processing",
        tags: ["发票", "自动化"],
      }),
    })
  ).wish;

  const publicB = (
    await createWish(owner.actor, {
      ...buildInput({
        title: `${marker} 销售数据同步到周报`,
        problemStatement: `每周都要把各渠道销售数据同步到周报系统（批次 ${marker}），数据 100X 核对全靠人工完成。`,
        usageScenario: `每周一上午把各渠道订单数据汇总到周报文档中（批次 ${marker}）。`,
        targetUser: "销售运营主管",
        categoryKey: "data_sync",
        occurrenceFrequency: "weekly",
        tags: ["周报", "同步"],
      }),
    })
  ).wish;

  const privateSame = (
    await createWish(owner.actor, {
      ...buildInput({
        title: `${marker} 私有机密发票需求`,
        problemStatement: `这条是私有需求，包含私密备注内容 SECRET_PRIVATE_BODY_${run}，绝不能出现在公开接口里。`,
        visibility: "private",
        confirmPublicConsent: false,
      }),
    })
  ).wish;

  const archivedWish = (
    await createWish(owner.actor, {
      ...buildInput({
        title: `${marker} 已归档发票需求`,
        visibility: "public",
        confirmPublicConsent: true,
      }),
    })
  ).wish;
  await archiveWish(owner.actor, archivedWish.id, {
    reason: "测试归档后不可见",
  });

  return { owner, run, marker, publicA, publicB, privateSame, archivedWish };
}

describe("M2 wish routes and public discovery (real PostgreSQL)", () => {
  it("serves categories publicly and exposes only allowlisted public summary/detail DTOs (AT-001, AT-023)", async () => {
    const { owner, marker, publicA, publicB, privateSame, archivedWish } =
      await setupDiscoveryCorpus();

    const catRes = await categoriesRoute(
      apiRequest("/api/v1/public/wish-categories"),
    );
    expect(catRes.status).toBe(200);
    expect(catRes.headers.get("cache-control")).toBe("no-store");
    const catBody = await json<{
      items: Array<{ key: string; label: string }>;
    }>(catRes);
    expect(catBody.items.length).toBe(10);
    expect(catBody.items.some((c) => c.key === "file_processing")).toBe(true);

    const listRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?q=${encodeURIComponent(marker)}&limit=50`,
      ),
    );
    expect(listRes.status).toBe(200);
    const listBody = await json<{
      items: Array<Record<string, unknown>>;
      page: number;
      limit: number;
      total: number;
    }>(listRes);
    expect(listBody.total).toBe(2);
    expect(listBody.items.map((item) => item.slug).sort()).toEqual(
      [publicA.slug, publicB.slug].sort(),
    );
    for (const item of listBody.items) {
      expect(Object.keys(item).sort()).toEqual(SUMMARY_KEYS);
    }
    const rawList = JSON.stringify(listBody);
    expect(rawList).not.toContain("ownerUserId");
    expect(rawList).not.toContain(owner.email);
    expect(rawList).not.toContain(privateSame.slug);
    expect(rawList).not.toContain(archivedWish.slug);
    expect(rawList).not.toContain("SECRET_PRIVATE_BODY_");

    // Public detail exact 18 fields.
    const detailRes = await publicDetailRoute(
      apiRequest(`/api/v1/public/wishes/${publicA.slug}`),
      { params: Promise.resolve({ slug: publicA.slug }) },
    );
    expect(detailRes.status).toBe(200);
    const detailBody = await json<{ wish: Record<string, unknown> }>(detailRes);
    expect(Object.keys(detailBody.wish).sort()).toEqual(PUBLIC_DETAIL_KEYS);
    const rawDetail = JSON.stringify(detailBody);
    expect(rawDetail).not.toContain(owner.actor.id);
    expect(rawDetail).not.toContain(owner.email);
    expect(rawDetail).not.toContain("workspaceSlug");
    expect(rawDetail).not.toContain("visibility");
    expect(rawDetail).not.toContain("email");
  });

  it("returns byte-identical 404 bodies for private, archived, unknown and malformed slugs (AT-002, AT-024)", async () => {
    const { publicA, privateSame, archivedWish } = await setupDiscoveryCorpus();

    const slugs = [
      privateSame.slug,
      archivedWish.slug,
      "0000000000000000zz",
      "bad-slug",
    ];
    const bodies: unknown[] = [];
    for (const slug of slugs) {
      const res = await publicDetailRoute(
        apiRequest(`/api/v1/public/wishes/${slug}`),
        {
          params: Promise.resolve({ slug }),
        },
      );
      expect(res.status).toBe(404);
      const body = await json<{ error: Record<string, unknown> }>(res);
      const err = { ...body.error };
      delete err.requestId;
      bodies.push({ code: (err as Record<string, unknown>).code, rest: err });
    }
    for (const body of bodies) {
      expect(body).toEqual(bodies[0]);
    }
    expect(publicA.slug).not.toBe(privateSame.slug);
  });

  it("supports Chinese substring search, wildcard escaping, filters, sort and consistent pagination (AT-023)", async () => {
    const { marker, publicA, publicB } = await setupDiscoveryCorpus();
    void marker;

    // Short Chinese substring recall ("发票" is a 2-char term).
    const chineseRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?q=${encodeURIComponent("发票")}&limit=50`,
      ),
    );
    const chineseBody = await json<{
      items: Array<{ slug: string }>;
      total: number;
    }>(chineseRes);
    expect(chineseBody.items.some((item) => item.slug === publicA.slug)).toBe(
      true,
    );
    expect(chineseBody.items.some((item) => item.slug === publicB.slug)).toBe(
      false,
    );

    // Literal percent: `100%` must not match `100X`.
    const pctRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?q=${encodeURIComponent(`${firstWord(publicA.title)} 100%`)}`,
      ),
    );
    const pctBody = await json<{
      items: Array<{ slug: string }>;
      total: number;
    }>(pctRes);
    expect(pctBody.total).toBe(1);
    expect(pctBody.items[0]?.slug).toBe(publicA.slug);

    // Category and tag filters + AND multi-token query.
    const filterRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?category=file_processing&tag=${encodeURIComponent("发票")}&q=${encodeURIComponent("整理 归档")}`,
      ),
    );
    const filterBody = await json<{
      items: Array<{ slug: string }>;
      total: number;
    }>(filterRes);
    expect(filterBody.items.some((item) => item.slug === publicA.slug)).toBe(
      true,
    );

    // Sort oldest vs newest on known pair.
    const oldestRes = await publicListRoute(
      apiRequest(
        `/api/v1/public/wishes?q=${encodeURIComponent(firstWord(publicA.title))}&sort=oldest`,
      ),
    );
    const oldestBody = await json<{
      items: Array<{ slug: string }>;
      total: number;
    }>(oldestRes);
    expect(oldestBody.total).toBe(2);
    expect(oldestBody.items[0]?.slug).toBe(publicA.slug);

    // Pagination total matches full WHERE count.
    const page1 = await json<{
      items: unknown[];
      total: number;
      page: number;
      limit: number;
    }>(
      await publicListRoute(
        apiRequest(
          `/api/v1/public/wishes?q=${encodeURIComponent(firstWord(publicA.title))}&page=1&limit=1`,
        ),
      ),
    );
    const page2 = await json<{ items: Array<{ slug: string }>; total: number }>(
      await publicListRoute(
        apiRequest(
          `/api/v1/public/wishes?q=${encodeURIComponent(firstWord(publicA.title))}&page=2&limit=1`,
        ),
      ),
    );
    expect(page1.total).toBe(2);
    expect(page1.items).toHaveLength(1);
    expect(page1.limit).toBe(1);
    expect(page2.total).toBe(2);
    expect(page2.items[0]?.slug).not.toBe(
      (page1.items[0] as { slug: string }).slug,
    );

    // Invalid filters -> 400 VALIDATION_ERROR, never leak archived/draft.
    for (const query of [
      "limit=51",
      "page=0",
      "status=archived",
      "status=draft",
      "sort=hack",
    ]) {
      const badRes = await publicListRoute(
        apiRequest(`/api/v1/public/wishes?${query}`),
      );
      expect(badRes.status).toBe(400);
      expect((await json(badRes)).error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("enforces auth, CSRF, field validation, strict PATCH, idempotency header and error envelope (AT-004/006/022/024/025)", async () => {
    // Anonymous -> 401 on all /wishes endpoints.
    const anonChecks: Array<Promise<Response>> = [
      privateListRoute(apiRequest("/api/v1/wishes")),
      createRoute(
        apiRequest("/api/v1/wishes", { method: "POST", body: buildInput() }),
      ),
      privateDetailRoute(
        apiRequest("/api/v1/wishes/11111111-1111-4111-8111-111111111111"),
        {
          params: Promise.resolve({
            wishId: "11111111-1111-4111-8111-111111111111",
          }),
        },
      ),
      updateRoute(
        apiRequest("/api/v1/wishes/11111111-1111-4111-8111-111111111111", {
          method: "PATCH",
          body: { title: "尝试匿名修改标题" },
        }),
        {
          params: Promise.resolve({
            wishId: "11111111-1111-4111-8111-111111111111",
          }),
        },
      ),
      visibilityRoute(
        apiRequest(
          "/api/v1/wishes/11111111-1111-4111-8111-111111111111/visibility",
          {
            method: "POST",
            body: { visibility: "public", confirmPublicConsent: true },
          },
        ),
        {
          params: Promise.resolve({
            wishId: "11111111-1111-4111-8111-111111111111",
          }),
        },
      ),
      archiveRoute(
        apiRequest(
          "/api/v1/wishes/11111111-1111-4111-8111-111111111111/archive",
          {
            method: "POST",
            body: {},
          },
        ),
        {
          params: Promise.resolve({
            wishId: "11111111-1111-4111-8111-111111111111",
          }),
        },
      ),
    ];
    const anonResponses = await Promise.all(anonChecks);
    for (const res of anonResponses) {
      expect(res.status).toBe(401);
      const body = await json(res);
      expect(body.error.code).toBe("AUTHENTICATION_REQUIRED");
      expect(body.error.requestId).toBeTruthy();
      expect(JSON.stringify(body)).not.toContain("Prisma");
      expect(JSON.stringify(body)).not.toContain("at ");
    }

    const owner: TestIdentity = await fixture.identity("apilifecycle");
    authState.actor = owner.actor;

    // CSRF: cross-origin and missing origin rejected; non-JSON media rejected.
    const csrfOrigin = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: buildInput(),
        headers: { origin: "https://evil.example.com" },
      }),
    );
    expect(csrfOrigin.status).toBe(403);
    const csrfNoOrigin = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: buildInput(),
        omitOrigin: true,
      }),
    );
    expect(csrfNoOrigin.status).toBe(403);
    const csrfText = await createRoute(
      new Request(`${BASE}/api/v1/wishes`, {
        method: "POST",
        headers: { origin: BASE, "content-type": "text/plain" },
        body: "{}",
      }),
    );
    expect(csrfText.status).toBe(415);

    // Field validation including currentSolution (AT-004) and missing public consent (C-07).
    const missingSolution = buildInput();
    delete (missingSolution as Record<string, unknown>).currentSolution;
    const badCreate = await createRoute(
      apiRequest("/api/v1/wishes", { method: "POST", body: missingSolution }),
    );
    expect(badCreate.status).toBe(400);
    const badCreateBody = await json(badCreate);
    expect(badCreateBody.error.code).toBe("VALIDATION_ERROR");
    expect(
      badCreateBody.error.details?.fields?.currentSolution?.length,
    ).toBeGreaterThan(0);

    const noConsent = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: buildInput({ visibility: "public", confirmPublicConsent: false }),
      }),
    );
    expect(noConsent.status).toBe(400);
    expect((await json(noConsent)).error.code).toBe("PUBLIC_CONSENT_REQUIRED");

    // Idempotent create via header: 201 then 200 replay with same wish id, 409 on payload mismatch.
    const idemKey = `route-idem-${randomUUID()}`;
    const validBody = buildInput({
      visibility: "private",
      confirmPublicConsent: false,
    });
    const res1 = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: validBody,
        headers: { "Idempotency-Key": idemKey },
      }),
    );
    expect(res1.status).toBe(201);
    const created = (await json<{ wish: Record<string, unknown> }>(res1)).wish;
    expect(Object.keys(created).sort()).toEqual(PRIVATE_DETAIL_KEYS);

    const res2 = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: validBody,
        headers: { "Idempotency-Key": idemKey },
      }),
    );
    expect(res2.status).toBe(200);
    expect((await json<{ wish: Record<string, unknown> }>(res2)).wish.id).toBe(
      created.id,
    );

    const resConflict = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: { ...validBody, title: "相同幂等键但完全不同的标题内容" },
        headers: { "Idempotency-Key": idemKey },
      }),
    );
    expect(resConflict.status).toBe(409);
    expect((await json(resConflict)).error.code).toBe("IDEMPOTENCY_CONFLICT");

    // PATCH strict: status/visibility rejected with field details; content update succeeds.
    const wishId = String(created.id);
    const patchForbiddenFields = await updateRoute(
      apiRequest(`/api/v1/wishes/${wishId}`, {
        method: "PATCH",
        body: {
          title: "尝试通过PATCH改标题",
          status: "validated",
          visibility: "public",
        },
      }),
      { params: Promise.resolve({ wishId }) },
    );
    expect(patchForbiddenFields.status).toBe(400);
    const pfBody = await json(patchForbiddenFields);
    expect(pfBody.error.code).toBe("VALIDATION_ERROR");
    expect(pfBody.error.details?.fields?.visibility).toBeTruthy();
    expect(pfBody.error.details?.fields?.status).toBeTruthy();

    const patchOk = await updateRoute(
      apiRequest(`/api/v1/wishes/${wishId}`, {
        method: "PATCH",
        body: { title: "更新后的需求标题内容" },
      }),
      { params: Promise.resolve({ wishId }) },
    );
    expect(patchOk.status).toBe(200);

    // Visibility switch via dedicated route then public visibility observable anonymously.
    const pubRes = await visibilityRoute(
      apiRequest(`/api/v1/wishes/${wishId}/visibility`, {
        method: "POST",
        body: { visibility: "public", confirmPublicConsent: true },
      }),
      { params: Promise.resolve({ wishId }) },
    );
    expect(pubRes.status).toBe(200);
    const pubWish = (await json<{ wish: Record<string, unknown> }>(pubRes))
      .wish;

    authState.actor = null;
    const publicAfter = await publicDetailRoute(
      apiRequest(`/api/v1/public/wishes/${pubWish.slug}`),
      { params: Promise.resolve({ slug: String(pubWish.slug) }) },
    );
    expect(publicAfter.status).toBe(200);

    // Private list scope and cross-user 404 vs workspace Member 403 semantics via API (AT-025).
    const other = await fixture.identity("otherapiuser");
    authState.actor = other.actor;
    const crossGet = await privateDetailRoute(
      apiRequest(`/api/v1/wishes/${wishId}`),
      { params: Promise.resolve({ wishId }) },
    );
    expect(crossGet.status).toBe(404);
    const crossNonUuid = await privateDetailRoute(
      apiRequest("/api/v1/wishes/not-a-uuid"),
      { params: Promise.resolve({ wishId: "not-a-uuid" }) },
    );
    expect(crossNonUuid.status).toBe(404);
    const myListRes = await privateListRoute(apiRequest("/api/v1/wishes"));
    expect(myListRes.status).toBe(200);
    const myList = await json<{
      items: Array<{ id: string }>;
      page: number;
      limit: number;
      total: number;
    }>(myListRes);
    expect(myList.items.some((item) => item.id === wishId)).toBe(false);
    expect(typeof myList.total).toBe("number");

    // Workspace member sees but gets 403 on modifying another member's wish via route.
    const wsSlug = uniqueSlug("apiws");
    const ws = await createWorkspace(owner.actor, {
      name: "API 权限工作区",
      slug: wsSlug,
      description: undefined,
    });
    fixture.trackWorkspace(ws.id);
    await getPrismaClient().workspaceMembership.create({
      data: { workspaceId: ws.id, userId: other.actor.id, role: "member" },
    });
    authState.actor = other.actor;
    const wsListRes = await privateListRoute(
      apiRequest(`/api/v1/wishes?workspaceSlug=${wsSlug}`),
    );
    expect(wsListRes.status).toBe(200);
    expect((await json<{ items: unknown[] }>(wsListRes)).items.length).toBe(0);

    authState.actor = owner.actor;
    const wsWishCreated = await createRoute(
      apiRequest("/api/v1/wishes", {
        method: "POST",
        body: buildInput({
          workspaceSlug: wsSlug,
          visibility: "private",
          confirmPublicConsent: false,
        }),
      }),
    );
    const wsWishId = (await json<{ wish: { id: string } }>(wsWishCreated)).wish
      .id;

    authState.actor = other.actor;
    const memberPatch = await updateRoute(
      apiRequest(`/api/v1/wishes/${wsWishId}`, {
        method: "PATCH",
        body: { title: "普通成员越权修改标题" },
      }),
      { params: Promise.resolve({ wishId: wsWishId }) },
    );
    expect(memberPatch.status).toBe(403);
    expect((await json(memberPatch)).error.code).toBe("WISH_ACTION_FORBIDDEN");
  });
});
