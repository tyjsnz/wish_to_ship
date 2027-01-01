import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ClipboardCheck,
  FlaskConical,
  MessageSquarePlus,
  MessageSquareText,
  Rocket,
  ShieldCheck,
} from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { WishCard } from "@/components/wish/wish-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getActor } from "@/modules/auth/actor";
import { listPublicWishes } from "@/modules/wish/application/wish-queries";

export const metadata: Metadata = {
  title: "Wish to Ship — 从真实问题开始建造",
  alternates: { canonical: "/" },
};

// 2026-12-30 M2: never serve stale wish counts/list from full route cache.
export const dynamic = "force-dynamic";

const steps = [
  {
    number: "01",
    title: "描述具体问题",
    description:
      "说明谁遇到了什么问题、在什么场景发生、现在怎么解决，而不是只写一句产品创意。",
    icon: MessageSquareText,
  },
  {
    number: "02",
    title: "收集证据并验证",
    description: "用样本、访谈、工作流数据和真实承诺判断问题是否值得继续。",
    icon: FlaskConical,
  },
  {
    number: "03",
    title: "编译可建造的 Brief",
    description:
      "把目标、范围、非目标和验收标准写清楚，让方案可以被理解和检验。",
    icon: ClipboardCheck,
  },
  {
    number: "04",
    title: "交付后验证采用",
    description: "只有真实用户试用并解决原问题，才算形成了一次有效的闭环。",
    icon: Rocket,
  },
] as const;

const foundations = [
  "Auth.js 邮箱魔法链接登录与工作区角色权限",
  "结构化需求录入与显式公开同意（转私有立即下架）",
  "证据类型、授权范围、人工核验与公开去重摘要",
  "受控状态流转（提交 → 分诊 → 验证 → 已验证 → Brief 起草中 → 待建造）",
  "Brief 多版本草稿、确认、发布与 Markdown 导出",
  "公开建造机会、承接申请与建造项目（申请不等于认领）",
  "五维机会评估（评级、理由、证据引用，版本追加）",
  "搜索、类别/标签筛选、跨工作区隔离与限流幂等",
] as const;

export default async function HomePage() {
  const actor = await getActor();
  // 2026-12-30 M2: real public wish preview from PostgreSQL, never demo fixtures.
  const latestPublic = await listPublicWishes({
    sort: "newest",
    page: 1,
    limit: 3,
  });

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1220px] flex-1 px-4 pt-7 pb-16 sm:px-7 lg:pt-9 lg:pb-24"
      >
        <section
          aria-labelledby="hero-title"
          className="relative isolate overflow-hidden rounded-[24px] bg-hero px-6 pt-9 pb-9 text-white sm:px-10 sm:pt-12 sm:pb-12 lg:grid lg:grid-cols-[1.35fr_0.65fr] lg:gap-12 lg:px-12 lg:py-14"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-48 -right-40 -z-10 size-[440px] rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -bottom-64 -z-10 size-[440px] rounded-full border border-white/10"
          />

          <div>
            <p className="text-[11px] font-semibold tracking-[0.17em] text-lime sm:text-xs">
              真实问题 · 真实证据 · 明确交付
            </p>
            <h1
              id="hero-title"
              className="mt-5 max-w-[780px] text-[clamp(1.8rem,7.7vw,4.05rem)] leading-[1.14] font-bold tracking-[-0.045em] text-balance"
            >
              别再猜用户想要什么。
              <span className="block text-lime">从真实问题开始建造。</span>
            </h1>
            <p className="mt-6 max-w-[680px] text-[15px] leading-7 text-white/78 sm:text-base">
              Wish to Ship
              把具体问题、验证证据、可建造的需求包和真实试用连成一条可追溯的闭环，帮助团队判断什么值得做，也让值得做的需求更容易被正确实现。
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/submit"
                className={buttonVariants({ variant: "lime", size: "lg" })}
              >
                提交具体问题
                <MessageSquarePlus aria-hidden="true" size={18} />
              </Link>
              <Link
                href="/discover"
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                浏览公开需求
                <ArrowRight aria-hidden="true" size={18} />
              </Link>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-semibold text-white/75">
              <a
                href="#how-it-works"
                className="inline-flex min-h-10 items-center gap-1.5 hover:text-lime"
              >
                看看闭环如何运转
                <ArrowDown aria-hidden="true" size={15} />
              </a>
              <a
                href="#current-stage"
                className="inline-flex min-h-10 items-center gap-1.5 hover:text-lime"
              >
                查看当前进展
                <ArrowRight aria-hidden="true" size={15} />
              </a>
            </div>
          </div>

          <aside className="relative mt-12 self-end rounded-[20px] border border-white/15 bg-white/[0.07] p-6 lg:mt-0">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-white/65">
              不是热度排行榜
            </p>
            <p className="mt-3 text-xl leading-8 font-semibold sm:text-2xl">
              证据先于结论，
              <br />
              交付后还要被真正使用。
            </p>
            <ul className="mt-6 space-y-3 border-t border-white/15 pt-5 text-sm text-white/75">
              <li>不把点赞当成需求强度</li>
              <li>不把付费意愿说成实际付款</li>
              <li>不把提交链接等同于解决问题</li>
            </ul>
          </aside>
        </section>

        <section
          aria-labelledby="latest-wishes-title"
          className="pt-14 sm:pt-20"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold tracking-[0.15em] text-green">
                公开需求市场 · 实时数据
              </p>
              <h2
                id="latest-wishes-title"
                className="mt-3 text-3xl font-bold tracking-[-0.03em] sm:text-4xl"
              >
                最新公开的具体问题
              </h2>
              <p className="mt-3 text-[15px] leading-7 text-muted">
                当前共有{" "}
                <strong className="font-mono text-ink">
                  {latestPublic.total}
                </strong>{" "}
                条公开且未归档的需求（来自数据库实时计数，不含私有或已归档内容）。
              </p>
            </div>
            <Link
              href="/discover"
              className={`${buttonVariants({ variant: "secondary" })} self-start`}
            >
              进入发现页搜索与筛选
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>

          {latestPublic.items.length > 0 ? (
            <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {latestPublic.items.map((wish) => (
                <WishCard key={wish.slug} wish={wish} />
              ))}
            </div>
          ) : (
            <div className="mt-8 rounded-card border border-dashed border-line bg-white p-8 text-center sm:p-10">
              <p className="text-lg font-bold">还没有公开需求</p>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-muted">
                平台刚开放需求录入，这里不会填充演示假数据。登录后即可提交第一个真实问题（默认私有，确认公开授权后才会出现在这里）。
              </p>
              <Link
                href="/submit"
                className={`${buttonVariants({ variant: "primary" })} mt-6`}
              >
                提交第一个问题
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
            </div>
          )}
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-it-works-title"
          className="scroll-mt-36 pt-16 sm:pt-20"
        >
          <div className="max-w-[720px]">
            <p className="text-xs font-semibold tracking-[0.15em] text-green">
              从问题到采用
            </p>
            <h2
              id="how-it-works-title"
              className="mt-3 text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-4xl"
            >
              一条围绕真实证据的闭环
            </h2>
            <p className="mt-4 text-[15px] leading-7 text-muted">
              每个环节都有明确的输入和产出。人工决定是否向前推进，平台负责保存依据、边界和状态变化。
            </p>
          </div>

          <ol className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.number}
                  className="flex min-h-[230px] flex-col rounded-card border border-line bg-white p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <span className="font-mono text-xs font-semibold text-green">
                      {step.number}
                    </span>
                    <Icon
                      aria-hidden="true"
                      size={21}
                      className="text-muted"
                      strokeWidth={1.7}
                    />
                  </div>
                  <h3 className="mt-8 text-[17px] font-bold">{step.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted">
                    {step.description}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        <section
          id="current-stage"
          aria-labelledby="current-stage-title"
          className="mt-16 scroll-mt-36 rounded-[24px] border border-line bg-white p-6 sm:p-10"
        >
          <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
            <div>
              <Badge variant="green">M1–M4 已落地 · 从证据到建造机会</Badge>
              <h2
                id="current-stage-title"
                className="mt-5 max-w-[620px] text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-4xl"
              >
                先把地基做稳，
                <br />
                再让真实需求流动起来。
              </h2>
              <p className="mt-5 max-w-[610px] text-[15px] leading-7 text-muted">
                身份、工作区与权限（M1）、公开需求市场与需求录入（M2）、证据收集、人工核验、分诊流转与五维机会评估（M3），以及
                Brief
                起草/确认/发布、公开建造机会、承接申请与建造项目（M4）已经接入真实
                PostgreSQL。交付审核、试用反馈与「已采用」（M5）仍按里程碑边界等待后续实现。
              </p>

              <div className="mt-8 grid gap-3 sm:grid-cols-2">
                {foundations.map((item) => (
                  <div
                    key={item}
                    className="flex items-start gap-3 rounded-xl border border-line bg-paper p-4 text-sm leading-6 font-semibold"
                  >
                    <ShieldCheck
                      aria-hidden="true"
                      size={18}
                      className="mt-0.5 shrink-0 text-green"
                    />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <aside className="flex flex-col rounded-[20px] bg-hero p-6 text-white sm:p-7">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold tracking-[0.15em] text-lime">
                  当前阶段
                </p>
                <span className="font-mono text-sm text-white/60">M4</span>
              </div>
              <h3 className="mt-5 text-2xl leading-9 font-semibold">
                Brief、公开建造机会与承接申请
              </h3>
              <ul className="mt-6 space-y-4 border-t border-white/15 pt-6 text-sm leading-6 text-white/78">
                <li>新提交需求初始状态固定为「已提交」（submitted）</li>
                <li>证据按类型与授权范围记录，人工核验后才计入公开摘要</li>
                <li>
                  受控流转：提交 → 分诊 → 验证中 → 已验证 → Brief 起草中 →
                  待建造
                </li>
                <li>Brief 多版本保存，确认并公开后才展示为公开建造机会</li>
                <li>
                  承接申请不代表认领：负责人接受后才创建建造项目并转入建造中
                </li>
                <li>五维评估逐项保存评级、理由与证据引用，不合成黑盒分数</li>
              </ul>
              <p className="mt-8 border-t border-white/15 pt-5 text-xs leading-6 text-white/55">
                交付、试用反馈与「已采用」（M5）尚未开放；公开页只展示需求提出者授权的问题字段与聚合证据计数，不公开证据正文或身份。
              </p>
            </aside>
          </div>
        </section>

        <p className="mt-8 max-w-[820px] text-xs leading-6 text-muted">
          页面只展示来自数据库中已确认公开记录的真实数量和内容；验证、Brief
          与建造统计只反映真实记录，交付与采用反馈（M5）开放前不会伪造。
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
