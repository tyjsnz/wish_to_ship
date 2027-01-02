import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { LEGAL_CONTACT_EMAIL, LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { getActor } from "@/modules/auth/actor";

export const metadata: Metadata = {
  title: "使用帮助",
  description:
    "Wish to Ship 使用指南：邮箱魔法链接登录、需求与证据、Brief 与公开建造机会、承接交付与试用反馈、账号数据导出与注销、常见问题。",
  alternates: { canonical: "/help" },
};

export const dynamic = "force-dynamic";

const linkClassName =
  "font-semibold text-green underline decoration-green/40 underline-offset-2 hover:text-[#0f5a42]";

const tableClassName =
  "mt-4 w-full min-w-[520px] border-collapse text-left text-sm leading-6";

const toc = [
  { id: "sign-in", label: "1. 快速开始：登录" },
  { id: "public", label: "2. 匿名用户可以做什么" },
  { id: "flow", label: "3. 完整使用流程" },
  { id: "roles", label: "4. 角色与权限速查" },
  { id: "account", label: "5. 账号、隐私与数据权利" },
  { id: "faq", label: "6. 常见问题" },
] as const;

function HelpSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2
        id={`${id}-title`}
        className="text-xl font-bold tracking-[-0.02em] text-ink"
      >
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7 text-muted [&_a]:font-semibold [&_a]:text-green [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold [&_strong]:text-ink">
        {children}
      </div>
    </section>
  );
}

function HelpSubsection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <h3 id={id} className="pt-2 text-base font-bold text-ink">
      {title}
      <div className="mt-1 text-[15px] leading-7 font-normal text-muted [&_a]:font-semibold [&_a]:text-green [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold [&_strong]:text-ink">
        {children}
      </div>
    </h3>
  );
}

function HelpList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-green">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

function HelpTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: ReactNode[][];
}) {
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
      <table className={tableClassName}>
        <thead className="border-b border-line bg-paper text-xs font-semibold text-ink">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-3 py-2.5">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-3 py-2.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function HelpPage() {
  const actor = await getActor();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-[900px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <header className="border-b border-line pb-8">
          <Badge variant="green">使用帮助</Badge>
          <h1 className="mt-4 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            使用帮助
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-7 text-muted">
            Wish to Ship
            是一个「从问题到产品」的协作平台：把真实遇到的问题写成需求，补充可核验的证据，形成公开建造机会，由开发者承接并交付，最后通过真实试用反馈确认「已被采用」。
          </p>
          <p className="mt-4 text-sm leading-6 text-muted">
            首次使用？先从{" "}
            <Link className={linkClassName} href="/sign-in">
              邮箱登录
            </Link>{" "}
            开始；遇到问题可联系{" "}
            <a className={linkClassName} href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
              {LEGAL_CONTACT_EMAIL}
            </a>
            。
          </p>
          <nav
            aria-label="帮助目录"
            className="mt-6 rounded-[18px] border border-line bg-paper p-4 text-sm leading-6"
          >
            <p className="font-bold text-ink">本页目录</p>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
              {toc.map((item) => (
                <li key={item.id}>
                  <Link className={linkClassName} href={`#${item.id}`}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <div className="mt-8 space-y-10 text-[15px] leading-7 text-muted">
          <HelpSection id="sign-in" title="1. 快速开始：登录">
            <p>
              本站<strong>没有密码</strong>
              ，使用邮箱一次性登录链接（魔法链接）：
            </p>
            <HelpList
              items={[
                <>
                  打开 <Link href="/sign-in">登录页</Link>
                  （或点击右上角「登录」）。
                </>,
                "输入你的邮箱，点击「发送登录链接」。",
                <>
                  前往邮箱查收来自 <strong>no-reply@wish.flacn.net</strong>{" "}
                  的邮件，点击邮件中的登录链接。
                </>,
                <>
                  登录链接<strong>一次性有效，24 小时后过期</strong>
                  ；如果没收到，请检查垃圾邮件/推广邮件文件夹，稍后再请求一次。
                </>,
              ]}
            />
            <p>
              登录或继续使用即表示你已阅读并同意{" "}
              <Link href={LEGAL_DOCUMENTS.terms.path}>《服务条款》</Link> 与{" "}
              <Link href={LEGAL_DOCUMENTS.privacy.path}>《隐私政策》</Link>。
            </p>
          </HelpSection>

          <HelpSection id="public" title="2. 匿名用户可以做什么">
            <p>无需登录即可浏览公开内容：</p>
            <HelpTable
              headers={["页面", "内容"]}
              rows={[
                ["首页 /", "平台介绍、最新公开需求与真实统计"],
                [
                  "发现需求 /discover",
                  "公开需求市场，支持中文关键词、类别、状态、标签、排序与分页",
                ],
                ["已验证 /validated", "已完成验证阶段的公开需求"],
                [
                  "建造机会 /build-opportunities",
                  "已确认公开 Brief 且进入「待建造」的公开机会",
                ],
                ["已交付 /shipped", "已被采用且公开同意的案例"],
                [
                  "需求详情 /wishes/[slug]",
                  "公开需求摘要与公开证据摘要（不含手机号、邮箱等隐私）",
                ],
                [
                  "法律页面",
                  <>
                    <Link href={LEGAL_DOCUMENTS.privacy.path}>隐私政策</Link>、
                    <Link href={LEGAL_DOCUMENTS.terms.path}>服务条款</Link>、
                    <Link href={LEGAL_DOCUMENTS.guidelines.path}>
                      内容与社区规范
                    </Link>
                  </>,
                ],
              ]}
            />
            <p>
              公开摘要只包含脱敏后的聚合信息，<strong>不会公开</strong>
              证据正文、用户邮箱、内部用户 ID
              或私有工作区信息。是否公开由需求创建者显式勾选同意决定，默认私有。
            </p>
          </HelpSection>

          <HelpSection id="flow" title="3. 完整使用流程（登录后）">
            <HelpSubsection id="flow-submit" title="3.1 提交一个需求">
              <p>
                点击顶部导航「提交问题」，进入{" "}
                <Link href="/submit">提交页</Link>
                ，填写问题陈述、背景、期望结果等；<strong>默认私有</strong>
                。只有主动勾选「公开同意」，需求才会出现在公开市场；可随时在需求详情页撤回公开同意或归档。提交后自动进入需求详情页。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="flow-workspace"
              title="3.2 工作区与成员（可选）"
            >
              <p>
                进入「我的工作区」<Link href="/workspaces">/workspaces</Link>{" "}
                创建工作区，并通过邮箱邀请成员。成员角色分为 Owner / Admin /
                Member；Owner 不能在工作区仍有其他成员时被注销账号（见第 5
                节）。邀请邮件同样来自 <strong>no-reply@wish.flacn.net</strong>
                ，邀请有有效期，过期需重新邀请。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="flow-evidence"
              title="3.3 补证据、核验与状态推进"
            >
              <p>
                在需求详情页的管理面板中，添加证据（样本意愿、访谈意愿、试用意愿、工作流数据等），有管理权限者可人工核验（通过
                / 驳回 / 重置）。<strong>证据不是投票</strong>
                ：数量多不等于需求成立，需要可核验的具体材料。
              </p>
              <p>
                「推进状态与机会评估」按受控路径逐步推进（例如 提交 → 分诊 →
                验证 →
                已验证），不能跨级跳状态。系统会展示进入「待建造」前的准入检查，并支持填写五维机会评估（评级、理由、证据引用、总体理由、建议）。公开需求详情页支持登记样本/访谈/试用意愿，默认私有，只有显式选择公开才计入去重公开摘要。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="flow-brief"
              title="3.4 写 Brief 并发布公开建造机会"
            >
              <p>
                状态推进到「已验证」后，在「Brief 与公开建造机会」面板填写 Brief
                草稿（MVP 范围、验收标准等）并保存。每次修改都会生成
                <strong>不可变的新版本</strong>，需要重新确认当前版本。当 Brief
                已发布+公开+当前版本已确认、且需求进入「待建造」后，
                <Link href="/build-opportunities">
                  /build-opportunities
                </Link>{" "}
                才会展示该机会；Brief 可撤回、可导出 Markdown。
              </p>
            </HelpSubsection>
            <HelpSubsection id="flow-build" title="3.5 承接建造机会">
              <p>
                在 <Link href="/build-opportunities">公开建造机会</Link>{" "}
                查看详情后（需求所有者不能申请自己的需求），提交建造方案（30–5000
                字）、预计周期与最多 5 个 http/https 作品链接。提交后状态为{" "}
                <code>pending</code>，<strong>不代表已认领</strong>
                ；同一机会重复申请会被拒绝。需求经理在需求管理页的 Brief
                面板接受或拒绝（拒绝需填写原因）；接受后系统会创建建造项目并把需求推进到「建造中」。承接者可在「我的承接」{" "}
                <Link href="/builds">/builds</Link>{" "}
                查看自己的申请与项目，发布进度更新并提交交付。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="flow-adopt"
              title="3.6 交付审核、试用反馈与「已采用」"
            >
              <p>
                承接者提交交付后，需求经理可「接受」或「要求修改」（需说明理由）。需求所有者可授权测试者参与试用；授权范围与提交时点由服务端记录。需求所有者或当时已授权的测试者可提交试用反馈，回答「是否试用过产品」「是否解决了核心问题」并填写说明。
              </p>
              <p>
                <strong>「接受交付」不会自动等于「已采用」</strong>
                ：只有当存在至少一条有效的正向反馈（已试用且解决核心问题，来自需求所有者或提交时有效授权的测试者，且针对项目最新交付），需求经理才能把状态从{" "}
                <code>shipped</code> 转换为 <code>adopted</code>。成为{" "}
                <code>adopted</code>{" "}
                且需求为公开、未归档、有显式公开同意时，才会出现在{" "}
                <Link href="/shipped">已交付案例页</Link>
                。若撤回最后一条有效正向反馈，已采用的需求会自动回退到{" "}
                <code>shipped</code>。
              </p>
            </HelpSubsection>
            <HelpSubsection id="flow-notify" title="3.7 站内通知与邮件">
              <p>
                顶部导航「通知」
                <Link href="/notifications">/notifications</Link>{" "}
                显示未读数；交付提交/接受/要求修改、反馈提交、需求被采用、被授权测试这
                6
                类事件会同时发送通知邮件。登录魔法链接与工作区邀请邮件即时发送；业务通知邮件由服务器每分钟处理一次队列，失败会按
                1/2/4/8/16 分钟退避重试，最多 5 次。
              </p>
            </HelpSubsection>
          </HelpSection>

          <HelpSection id="roles" title="4. 角色与权限速查">
            <HelpTable
              headers={["角色", "能做什么"]}
              rows={[
                [
                  "访客（未登录）",
                  "浏览公开需求、公开证据摘要、公开建造机会、已采用案例与法律页面",
                ],
                [
                  "登录用户",
                  "提交需求、申请承接、登记意愿、提交交付与反馈、管理自己的账号",
                ],
                [
                  "需求创建者 / 需求经理",
                  "管理自己的需求：证据核验、状态推进、Brief 编辑发布、申请审批、交付审核、授权测试者、转换 adopted",
                ],
                ["工作区 Owner / Admin", "管理成员与邀请、管理工作区需求"],
                [
                  "平台审核员",
                  "在 /moderation 对公开需求分诊、归档/恢复与核验公开证据；看不到私有内容，也不管理 Brief/承接申请",
                ],
              ]}
            />
          </HelpSection>

          <HelpSection id="account" title="5. 账号、隐私与数据权利">
            <p>
              打开「账号」<Link href="/account">/account</Link>
              （未登录会自动跳转到登录页）：
            </p>
            <HelpList
              items={[
                <>
                  <strong>导出个人数据</strong>
                  ：点击导出，浏览器下载{" "}
                  <code>wish-to-ship-export-&lt;日期&gt;.json</code>
                  ，包含你本人创建/接收的数据。导出仅含本人数据，不含他人信息、登录凭据、会话、限流计数或幂等哈希；每次导出都会写入审计记录（最多
                  5 次/小时）。
                </>,
                <>
                  <strong>注销账号</strong>
                  ：输入与登录邮箱完全一致的邮箱地址后确认。注销会撤销你发出的待处理邀请、删除成员关系/站内通知/私有邮件队列/会话与登录凭据，并将账号匿名化为「已注销用户」；你曾发布的公开内容会保留并归属该匿名化身份，原邮箱之后可以重新注册为新账号（最多
                  3 次/小时）。
                </>,
                <>
                  <strong>注销阻塞情形</strong>
                  ：如果你仍是「还有其它成员」的工作区
                  Owner，需要先转移所有权或移除其他成员；页面会列出阻塞的工作区及直达链接。
                </>,
                <>
                  <strong>保留期限</strong>
                  ：站内通知 90 天、已发送/失败的邮件队列 30 天（
                  <code>pending</code> 永不删除）、幂等键 30 天、限流计数 1
                  天、审计日志 730 天；到期由服务器每日自动清理。
                </>,
              ]}
            />
            <p>
              详细规则见{" "}
              <Link href={LEGAL_DOCUMENTS.privacy.path}>《隐私政策》</Link>、
              <Link href={LEGAL_DOCUMENTS.terms.path}>《服务条款》</Link> 与{" "}
              <Link href={LEGAL_DOCUMENTS.guidelines.path}>
                《内容与社区规范》
              </Link>
              。
            </p>
          </HelpSection>

          <HelpSection id="faq" title="6. 常见问题">
            <HelpSubsection id="faq-mail" title="收不到登录邮件？">
              <p>
                检查垃圾邮件/推广邮件文件夹，发件人为{" "}
                <strong>no-reply@wish.flacn.net</strong>
                ；确认邮箱拼写无误，稍等 1–2 分钟再重新请求；登录链接 24
                小时过期且只能用一次。如仍收不到，请联系{" "}
                <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
                  {LEGAL_CONTACT_EMAIL}
                </a>
                。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="faq-visibility"
              title="为什么我看不到某个需求或证据？"
            >
              <p>
                私有需求、私有证据与工作区内部信息仅对有权限的成员可见；公开列表只展示已获显式公开同意且未归档的内容。平台审核员也看不到私有内容。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="faq-adopt"
              title="为什么「接受交付」后状态没有变成「已采用」？"
            >
              <p>
                「已采用」需要至少一条有效正向试用反馈，且只能由需求经理从{" "}
                <code>shipped</code> 手动转换。见 3.6 节。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="faq-delete"
              title="注销时提示 409 ACCOUNT_DELETION_BLOCKED？"
            >
              <p>
                你仍是含其他成员的工作区
                Owner。按页面列出的工作区链接进入，先转移所有权或移除其他成员，再重试注销。
              </p>
            </HelpSubsection>
            <HelpSubsection id="faq-rate" title="提示 429 RATE_LIMITED？">
              <p>
                请求过于频繁，请按提示的 <code>Retry-After</code>{" "}
                等待后再试（例如申请 10 次/小时、交付 10 次/小时、反馈 20
                次/小时、导出 5 次/小时、注销 3 次/小时）。
              </p>
            </HelpSubsection>
            <HelpSubsection
              id="faq-scope"
              title="本站支持支付、AI 自动生成 Brief 或附件上传吗？"
            >
              <p>
                暂不支持。当前版本不包含支付、AI
                生成、对象存储或公开开发者信用分；请按实际能力使用。
              </p>
            </HelpSubsection>
          </HelpSection>
        </div>

        <aside className="mt-12 rounded-[22px] border border-line bg-paper p-5 text-sm leading-6 sm:p-6">
          <p className="font-bold text-ink">相关文档与建议体验路径</p>
          <p className="mt-2 text-muted">
            首次体验建议：登录 → 提交一条私有需求 → 添加并核验证据 →
            推进到「已验证」→ 写 Brief 并发布公开 → 用第二个邮箱申请承接 →
            审批、交付、反馈与采用 → 在「账号」页试一次数据导出。
          </p>
          <ul className="mt-3 space-y-2">
            {Object.values(LEGAL_DOCUMENTS).map((doc) => (
              <li key={doc.key}>
                <Link className={linkClassName} href={doc.path}>
                  《{doc.title}》
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-6 text-muted">
            帮助与产品说明：{" "}
            <a className={linkClassName} href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
              {LEGAL_CONTACT_EMAIL}
            </a>
          </p>
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}
