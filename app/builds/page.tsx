import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Hammer, Send } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { getActor } from "@/modules/auth/actor";
import {
  listMyApplicationsForActor,
  listMyProjectsForActor,
} from "@/modules/build/application/application-service";
import {
  BUILD_APPLICATION_STATUS_LABELS,
  BUILD_PROJECT_STATUS_LABELS,
  type BuildApplicationStatus,
  type BuildProjectStatus,
} from "@/modules/build/constants";

export const metadata: Metadata = {
  title: "我的建造承接",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export default async function BuildsPage() {
  const actor = await getActor();
  if (!actor) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent("/builds")}`);
  }

  const [applications, projectsResult] = await Promise.all([
    listMyApplicationsForActor(actor),
    listMyProjectsForActor(actor),
  ]);
  const projects = projectsResult.items;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.15em] text-green">
            Builds · 我的承接
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            我的建造承接
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            查看你提交的承接申请，以及负责人已接受、正在进行的建造项目。申请状态为「待处理」时尚未认领需求，只有被接受后才会出现建造项目。
          </p>
        </div>

        <Notice tone="info" className="mt-6">
          进入项目工作台可提交进度更新与交付物、审核交付并查看试用反馈。交付被接受不等于需求已采用：需要原始需求者或授权测试者提交有效正向反馈后，由需求负责人将需求转为「已采用」。
        </Notice>

        <section aria-label="我的承接申请" className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Send aria-hidden="true" size={18} className="text-green" />
              我的承接申请 ·{" "}
              <span data-testid="my-applications-total">
                {applications.length}
              </span>{" "}
              条
            </h2>
            <Link
              href="/build-opportunities"
              className="text-sm font-semibold text-green hover:underline"
            >
              浏览公开建造机会
            </Link>
          </div>

          {applications.length > 0 ? (
            <div className="mt-4 space-y-4">
              {applications.map((application) => {
                const statusLabel =
                  BUILD_APPLICATION_STATUS_LABELS[
                    application.status as BuildApplicationStatus
                  ] ?? application.status;
                return (
                  <article
                    key={application.id}
                    data-testid="my-application-item"
                    className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-green">
                          {application.wishPublicRef}
                        </span>
                        <Badge
                          variant={
                            application.status === "accepted"
                              ? "green"
                              : application.status === "rejected"
                                ? "neutral"
                                : "lime"
                          }
                        >
                          {statusLabel}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted">
                        提交于 {formatDateTime(application.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold break-words">
                      {application.briefTitle}
                    </h3>
                    <p className="mt-2 text-sm leading-6 whitespace-pre-wrap text-muted">
                      {application.proposal}
                    </p>
                    <p className="mt-3 text-xs text-muted">
                      预计周期：{application.estimatedDuration ?? "未填写"}
                      {application.decisionReason
                        ? ` · 负责人说明：${application.decisionReason}`
                        : ""}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      {application.status !== "accepted" ? (
                        <Link
                          href={`/build-opportunities/${application.briefId}`}
                          className="text-sm font-semibold text-green hover:underline"
                        >
                          查看建造机会
                        </Link>
                      ) : application.projectId ? (
                        <Link
                          href={`/builds/${application.projectId}`}
                          className="text-sm font-semibold text-green hover:underline"
                        >
                          进入项目工作台
                        </Link>
                      ) : null}
                      <Link
                        href={`/wishes/${application.wishSlug}`}
                        className="text-sm font-semibold text-green hover:underline"
                      >
                        查看公开需求
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div
              className="mt-4 flex flex-col items-start rounded-card border border-dashed border-line bg-white p-8 sm:p-10"
              data-testid="my-applications-empty"
            >
              <Send aria-hidden="true" size={28} className="text-green" />
              <h3 className="mt-4 text-xl font-bold">还没有提交过承接申请</h3>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
                在公开建造机会详情页查看 Brief
                后，可以提交承接方案。申请提交后需等待需求负责人接受。
              </p>
              <Link
                href="/build-opportunities"
                className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-green px-4 text-sm font-bold text-white hover:bg-[#0f5a42]"
              >
                查看公开建造机会
              </Link>
            </div>
          )}
        </section>

        <section aria-label="我参与的建造项目" className="mt-10">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Hammer aria-hidden="true" size={18} className="text-green" />
            我参与的建造项目 ·{" "}
            <span data-testid="my-projects-total">{projects.length}</span> 个
          </h2>

          {projects.length > 0 ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {projects.map((project) => {
                const statusLabel =
                  BUILD_PROJECT_STATUS_LABELS[
                    project.status as BuildProjectStatus
                  ] ?? project.status;
                return (
                  <article
                    key={project.id}
                    data-testid="my-project-item"
                    className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-green">
                        {project.wishPublicRef}
                      </span>
                      <Badge variant="lime">{statusLabel}</Badge>
                      <span className="text-xs text-muted">
                        项目编号 {project.id.slice(0, 8)}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold break-words">
                      {project.title}
                    </h3>
                    <p className="mt-2 text-xs leading-6 text-muted">
                      建造者：{project.builderDisplayName} · 创建于{" "}
                      {formatDateTime(project.createdAt)}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <Link
                        href={`/builds/${project.id}`}
                        className="inline-flex text-sm font-semibold text-green hover:underline"
                      >
                        进入项目工作台
                      </Link>
                      <Link
                        href={`/wishes/${project.wishSlug}`}
                        className="inline-flex text-sm font-semibold text-green hover:underline"
                      >
                        查看公开需求
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div
              className="mt-4 flex flex-col items-start rounded-card border border-dashed border-line bg-white p-8 sm:p-10"
              data-testid="my-projects-empty"
            >
              <Hammer aria-hidden="true" size={28} className="text-green" />
              <h3 className="mt-4 text-xl font-bold">还没有进行中的建造项目</h3>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
                当需求负责人接受了你的承接申请后，这里会出现对应的建造项目，并记录项目状态历史。
              </p>
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
