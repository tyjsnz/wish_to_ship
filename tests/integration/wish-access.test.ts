import { afterAll, afterEach, describe, expect, it } from "vitest";

import { parseInput } from "@/lib/http/validation";
import { disconnectPrisma, getPrismaClient } from "@/lib/db/prisma";
import { createWorkspace } from "@/modules/workspace/application/workspace-service";
import {
  createWish,
  updateWishContent,
  changeWishVisibility,
  archiveWish,
} from "@/modules/wish/application/wish-service";
import {
  getPrivateWishForActor,
  listWishesForActor,
} from "@/modules/wish/application/wish-queries";
import {
  privateWishQuerySchema,
  wishCreateSchema,
} from "@/modules/wish/validation";
import {
  uniqueSlug,
  IntegrationFixture,
} from "../support/integration-fixtures";

// 2026-12-30 M2: real-PostgreSQL cross-user / cross-workspace / role permission matrix (AT-002, AT-003, AT-025).

const fixture = new IntegrationFixture();

afterEach(async () => {
  await fixture.cleanup();
});

afterAll(async () => {
  await fixture.cleanup();
  await disconnectPrisma();
});

function baseInput(overrides: Record<string, unknown> = {}) {
  return parseInput(wishCreateSchema, {
    title: "权限矩阵测试需求标题",
    problemStatement:
      "这是一段用于验证不同用户和工作区角色访问权限的问题描述正文。",
    targetUser: "权限测试目标用户",
    usageScenario: "用于验证跨用户与跨工作区访问控制的使用场景。",
    occurrenceFrequency: "weekly",
    currentSolution: "目前没有解决办法",
    visibility: "private",
    ...overrides,
  });
}

async function expectStatus(
  promise: Promise<unknown>,
  status: number,
  code: string,
) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

describe("wish access control with real PostgreSQL (M2)", () => {
  it("enforces personal, workspace-member, role and platform-moderator boundaries (AT-002/003/025)", async () => {
    const owner = await fixture.identity("wsowner");
    const creatorMember = await fixture.identity("wsmembercreator");
    const plainMember = await fixture.identity("wsmemberplain");
    const adminUser = await fixture.identity("wsadmin");
    const outsider = await fixture.identity("outsider");
    const moderatorBase = await fixture.identity("moderator");
    await getPrismaClient().appUser.update({
      where: { id: moderatorBase.actor.id },
      data: { isPlatformModerator: true },
    });
    const moderator = {
      ...moderatorBase.actor,
      isPlatformModerator: true,
    };

    const wsSlug = uniqueSlug("acl");
    const workspace = await createWorkspace(owner.actor, {
      name: "权限矩阵工作区",
      slug: wsSlug,
      description: undefined,
    });
    fixture.trackWorkspace(workspace.id);
    const prisma = getPrismaClient();
    await prisma.workspaceMembership.createMany({
      data: [
        {
          workspaceId: workspace.id,
          userId: creatorMember.actor.id,
          role: "member",
        },
        {
          workspaceId: workspace.id,
          userId: plainMember.actor.id,
          role: "member",
        },
        {
          workspaceId: workspace.id,
          userId: adminUser.actor.id,
          role: "admin",
        },
      ],
    });

    // Personal private wish of owner.
    const { wish: personal } = await createWish(owner.actor, baseInput());
    expect((await getPrivateWishForActor(owner.actor, personal.id)).id).toBe(
      personal.id,
    );
    await expectStatus(
      getPrivateWishForActor(plainMember.actor, personal.id),
      404,
      "WISH_NOT_FOUND",
    );
    await expectStatus(
      getPrivateWishForActor(moderator, personal.id),
      404,
      "WISH_NOT_FOUND",
    );
    await expectStatus(
      updateWishContent(plainMember.actor, personal.id, {
        title: "越权修改他人个人需求标题",
      }),
      404,
      "WISH_NOT_FOUND",
    );

    // Workspace private wish created by a plain member (creatorMember).
    const { wish: wsWish } = await createWish(creatorMember.actor, {
      ...baseInput(),
      workspaceSlug: wsSlug,
    });

    // Outsider and platform moderator cannot see even though moderator flag is set.
    for (const stranger of [outsider.actor, moderator]) {
      await expectStatus(
        getPrivateWishForActor(stranger, wsWish.id),
        404,
        "WISH_NOT_FOUND",
      );
      await expectStatus(
        updateWishContent(stranger, wsWish.id, {
          title: "外部用户尝试修改工作区需求标题",
        }),
        404,
        "WISH_NOT_FOUND",
      );
      await expectStatus(
        changeWishVisibility(stranger, wsWish.id, {
          visibility: "public",
          confirmPublicConsent: true,
        }),
        404,
        "WISH_NOT_FOUND",
      );
      await expectStatus(
        archiveWish(stranger, wsWish.id, {}),
        404,
        "WISH_NOT_FOUND",
      );
    }

    // Public visibility of a workspace wish never makes private DTO public; outsider still gets 404 on private endpoint.
    await changeWishVisibility(owner.actor, wsWish.id, {
      visibility: "public",
      confirmPublicConsent: true,
    });
    await expectStatus(
      getPrivateWishForActor(outsider.actor, wsWish.id),
      404,
      "WISH_NOT_FOUND",
    );

    // Plain member B can VIEW wish of member A, with permissions all false, and mutations return 403.
    const viewByPeer = await getPrivateWishForActor(
      plainMember.actor,
      wsWish.id,
    );
    expect(viewByPeer.permissions).toEqual({
      canEdit: false,
      canChangeVisibility: false,
      canArchive: false,
    });
    await expectStatus(
      updateWishContent(plainMember.actor, wsWish.id, {
        title: "普通成员尝试修改他人需求",
      }),
      403,
      "WISH_ACTION_FORBIDDEN",
    );
    await expectStatus(
      changeWishVisibility(plainMember.actor, wsWish.id, {
        visibility: "private",
      }),
      403,
      "WISH_ACTION_FORBIDDEN",
    );
    await expectStatus(
      archiveWish(plainMember.actor, wsWish.id, {}),
      403,
      "WISH_ACTION_FORBIDDEN",
    );

    // Creator and workspace Admin can manage; archive allowed by Admin.
    const updatedByCreator = await updateWishContent(
      creatorMember.actor,
      wsWish.id,
      {
        currentSolution: "用群共享表格临时登记",
      },
    );
    expect(updatedByCreator.currentSolution).toBe("用群共享表格临时登记");
    const viewByAdmin = await getPrivateWishForActor(
      adminUser.actor,
      wsWish.id,
    );
    expect(viewByAdmin.permissions.canEdit).toBe(true);
    expect(viewByAdmin.permissions.canArchive).toBe(true);
    const archivedByAdmin = await archiveWish(adminUser.actor, wsWish.id, {
      reason: "管理员确认暂不推进",
    });
    expect(archivedByAdmin.status).toBe("archived");

    // Non-member workspaceSlug filter is indistinguishable 404 WORKSPACE_NOT_FOUND.
    await expectStatus(
      listWishesForActor(
        outsider.actor,
        parseInput(privateWishQuerySchema, { workspaceSlug: wsSlug }),
      ),
      404,
      "WORKSPACE_NOT_FOUND",
    );

    // Removed creator loses access to workspace wish (no longer a workspace member).
    const { wish: memberOnlyWish } = await createWish(creatorMember.actor, {
      ...baseInput(),
      workspaceSlug: wsSlug,
    });
    await prisma.workspaceMembership.deleteMany({
      where: { workspaceId: workspace.id, userId: creatorMember.actor.id },
    });
    await expectStatus(
      getPrivateWishForActor(creatorMember.actor, memberOnlyWish.id),
      404,
      "WISH_NOT_FOUND",
    );
  });

  it("lists only personal + member-workspace wishes with optional filters", async () => {
    const alice = await fixture.identity("alice");
    const bob = await fixture.identity("bob");
    const wsASlug = uniqueSlug("wsa");
    const wsBSlug = uniqueSlug("wsb");
    const wsA = await createWorkspace(alice.actor, {
      name: "Alice 团队",
      slug: wsASlug,
      description: undefined,
    });
    const wsB = await createWorkspace(bob.actor, {
      name: "Bob 团队",
      slug: wsBSlug,
      description: undefined,
    });
    fixture.trackWorkspace(wsA.id);
    fixture.trackWorkspace(wsB.id);
    await getPrismaClient().workspaceMembership.create({
      data: { workspaceId: wsA.id, userId: bob.actor.id, role: "member" },
    });

    const { wish: alicePersonal } = await createWish(alice.actor, baseInput());
    const { wish: bobPersonal } = await createWish(bob.actor, baseInput());
    const { wish: inWsA } = await createWish(alice.actor, {
      ...baseInput(),
      workspaceSlug: wsASlug,
    });
    const { wish: inWsB } = await createWish(bob.actor, {
      ...baseInput(),
      workspaceSlug: wsBSlug,
    });

    const aliceList = await listWishesForActor(
      alice.actor,
      parseInput(privateWishQuerySchema, { limit: 50 }),
    );
    const ids = aliceList.items.map((item) => item.id);
    expect(ids).toContain(alicePersonal.id);
    expect(ids).toContain(inWsA.id);
    expect(ids).not.toContain(inWsB.id);
    expect(ids).not.toContain(bobPersonal.id);

    // Bob is a member of wsA so sees inWsA; workspaceSlug filter scopes results.
    const bobWsAList = await listWishesForActor(
      bob.actor,
      parseInput(privateWishQuerySchema, { workspaceSlug: wsASlug }),
    );
    expect(
      bobWsAList.items.every((item) => item.workspaceSlug === wsASlug),
    ).toBe(true);
    expect(bobWsAList.items.map((item) => item.id)).toContain(inWsA.id);
    expect(bobWsAList.items.map((item) => item.id)).not.toContain(
      bobPersonal.id,
    );

    // Visibility filter
    const privateOnly = await listWishesForActor(
      alice.actor,
      parseInput(privateWishQuerySchema, { visibility: "private" }),
    );
    expect(
      privateOnly.items.every((item) => item.visibility === "private"),
    ).toBe(true);
  });

  it("returns uniform 404 for non-UUID and nonexistent wishIds", async () => {
    const alice = await fixture.identity("uuidcheck");
    await expectStatus(
      getPrivateWishForActor(alice.actor, "not-a-uuid"),
      404,
      "WISH_NOT_FOUND",
    );
    await expectStatus(
      getPrivateWishForActor(
        alice.actor,
        "00000000-0000-4000-8000-000000000000",
      ),
      404,
      "WISH_NOT_FOUND",
    );
  });
});
