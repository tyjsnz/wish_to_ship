import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountDataPanel } from "@/components/account/account-data-panel";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { getActor } from "@/modules/auth/actor";

export const metadata: Metadata = {
  title: "账号与数据",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const legalDocs = [
  LEGAL_DOCUMENTS.privacy,
  LEGAL_DOCUMENTS.terms,
  LEGAL_DOCUMENTS.guidelines,
];

export default async function AccountPage() {
  const actor = await getActor();
  if (!actor) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent("/account")}`);
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[900px] flex-1 px-4 py-8 sm:px-7 sm:py-10"
      >
        <div className="max-w-2xl">
          <Badge variant="green">Account · 账号与数据</Badge>
          <h1 className="mt-4 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            管理你的账号与个人数据
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            查看账号信息、导出你的数据或注销账号。相关处理规则见{" "}
            <Link
              href="/privacy"
              className="font-semibold text-green underline underline-offset-2"
            >
              《隐私政策》
            </Link>
            。
          </p>
        </div>

        <section
          aria-labelledby="account-info-title"
          className="mt-8 rounded-[22px] border border-line bg-white p-5 sm:p-6"
        >
          <h2 id="account-info-title" className="text-lg font-bold">
            账号信息
          </h2>
          <dl className="mt-4 grid gap-4 text-sm leading-6 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-muted">登录邮箱</dt>
              <dd className="mt-1 font-semibold break-all text-ink">
                {actor.email}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">显示名</dt>
              <dd className="mt-1 font-semibold text-ink">
                {actor.displayName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">登录方式</dt>
              <dd className="mt-1 text-ink">邮箱一次性魔法链接（无密码）</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">账号角色</dt>
              <dd className="mt-1 text-ink">
                {actor.isPlatformModerator ? "平台审核员" : "普通用户"}
              </dd>
            </div>
          </dl>
        </section>

        <div className="mt-6 space-y-6">
          <AccountDataPanel email={actor.email} />
        </div>

        <section className="mt-6 rounded-[22px] border border-line bg-paper p-5 text-sm leading-6 sm:p-6">
          <h2 className="font-bold text-ink">法律与规则</h2>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {legalDocs.map((doc) => (
              <li key={doc.key}>
                <Link
                  href={doc.path}
                  className="font-semibold text-green underline underline-offset-2"
                >
                  《{doc.title}》
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
