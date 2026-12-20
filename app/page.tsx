import {
  ArrowDown,
  ArrowRight,
  ClipboardCheck,
  FlaskConical,
  MessageSquareText,
  Rocket,
  ShieldCheck,
} from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/ui/cn";
import { getActor } from "@/modules/auth/actor";

const steps = [
  {
    number: "01",
    title: "描述具体问题",
    description:
      "说明谁遇到了什么问题、在什么场景发生，而不是只写一句产品创意。",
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
  "Auth.js 邮箱魔法链接登录",
  "工作区、成员与邀请的真实持久化",
  "服务端 Owner / Admin / Member 权限",
  "跨工作区隔离与最后 Owner 保护",
] as const;

export default async function HomePage() {
  const actor = await getActor();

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
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href="#how-it-works"
                className={cn(
                  buttonVariants({ variant: "lime", size: "lg" }),
                  "self-start",
                )}
              >
                看看闭环如何运转
                <ArrowDown aria-hidden="true" size={17} />
              </a>
              <a
                href="#current-stage"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "self-start",
                )}
              >
                查看当前进展
                <ArrowRight aria-hidden="true" size={17} />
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
          id="how-it-works"
          aria-labelledby="how-it-works-title"
          className="scroll-mt-24 pt-16 sm:pt-20"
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
          className="mt-16 scroll-mt-24 rounded-[24px] border border-line bg-white p-6 sm:p-10"
        >
          <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
            <div>
              <Badge variant="green">M1 · 身份与工作区</Badge>
              <h2
                id="current-stage-title"
                className="mt-5 max-w-[620px] text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-4xl"
              >
                先把地基做稳，
                <br />
                再逐步打开业务闭环。
              </h2>
              <p className="mt-5 max-w-[610px] text-[15px] leading-7 text-muted">
                当前处于 M1
                身份、工作区与权限阶段。可以使用邮箱魔法链接登录、创建私有工作区并邀请成员；需求提交、市场与验证流程仍按里程碑边界等待后续实现。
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
                <span className="font-mono text-sm text-white/60">M1</span>
              </div>
              <h3 className="mt-5 text-2xl leading-9 font-semibold">
                身份与工作区
              </h3>
              <ul className="mt-6 space-y-4 border-t border-white/15 pt-6 text-sm leading-6 text-white/78">
                <li>成熟认证库负责登录会话、Cookie 与 CSRF</li>
                <li>Owner、Admin、Member 服务端权限与最后 Owner 保护</li>
                <li>显式邀请、Token 哈希、单次使用与邮箱匹配</li>
                <li>工作区读取按成员关系隔离，并写入事务内审计</li>
              </ul>
              <p className="mt-8 border-t border-white/15 pt-5 text-xs leading-6 text-white/55">
                需求与公开市场将在 M2 开放，本阶段没有虚构需求或市场统计。
              </p>
            </aside>
          </div>
        </section>

        <p className="mt-8 max-w-[820px] text-xs leading-6 text-muted">
          UI
          原型中的数量和卡片仅用于演示视觉方向，不代表真实市场数据。真实产品只会展示来自已确认公开记录的信息。
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
