import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";

import { SignInForm } from "@/components/auth/sign-in-form";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import { safeRelativeCallbackUrl } from "@/lib/auth/redirect";
import { getActor } from "@/modules/auth/actor";

export const metadata: Metadata = {
  title: "登录",
  robots: { index: false, follow: false },
};

function firstParam(value: string | string[] | undefined): string | null {
  return typeof value === "string"
    ? value
    : Array.isArray(value)
      ? (value[0] ?? null)
      : null;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeRelativeCallbackUrl(firstParam(params.callbackUrl));
  const errorCode = firstParam(params.error);
  const actor = await getActor();
  if (actor) {
    redirect(callbackUrl);
  }

  const initialNotice = errorCode
    ? errorCode === "Verification"
      ? "登录链接无效、已使用或已过期。请重新发送一封登录邮件。"
      : "登录未完成，请重新尝试发送登录链接。"
    : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={null} />
      <main
        id="main-content"
        className="mx-auto grid w-full max-w-[1100px] flex-1 gap-8 px-4 py-10 sm:px-7 sm:py-16 lg:grid-cols-[1fr_0.9fr] lg:items-center lg:gap-16"
      >
        <section aria-labelledby="sign-in-title">
          <Badge variant="green">M1 · 身份与工作区</Badge>
          <h1
            id="sign-in-title"
            className="mt-5 text-3xl leading-tight font-bold tracking-[-0.035em] sm:text-4xl"
          >
            用邮箱登录，
            <br />
            进入你的工作区。
          </h1>
          <p className="mt-4 max-w-[560px] text-[15px] leading-7 text-muted">
            Wish to Ship
            使用成熟认证库发送一次性邮箱魔法链接，不需要设置密码。登录后才能创建工作区、邀请成员或访问私有工作区数据。
          </p>
          <ul className="mt-8 space-y-4">
            <li className="flex gap-3 text-sm leading-6">
              <KeyRound
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-green"
                size={18}
              />
              <span>
                同一邮箱再次登录会回到同一个账号，登录链接只能使用一次。
              </span>
            </li>
            <li className="flex gap-3 text-sm leading-6">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-green"
                size={18}
              />
              <span>
                会话由认证库在服务端解析；角色与工作区权限始终由服务端检查。
              </span>
            </li>
          </ul>
        </section>

        <section
          aria-labelledby="sign-in-form-title"
          className="rounded-[24px] border border-line bg-white p-6 sm:p-8"
        >
          <h2 id="sign-in-form-title" className="text-xl font-bold">
            登录或首次进入
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            输入邮箱后，打开邮件里的一次性链接即可完成登录。
          </p>
          <div className="mt-6">
            <SignInForm
              callbackUrl={callbackUrl}
              initialNotice={initialNotice}
            />
          </div>
          <p className="mt-5 text-xs leading-6 text-muted">
            登录或继续使用即表示你已阅读并同意{" "}
            <Link
              href="/terms"
              className="font-semibold text-green underline underline-offset-2 hover:text-[#0f5a42]"
            >
              《服务条款》
            </Link>{" "}
            与{" "}
            <Link
              href="/privacy"
              className="font-semibold text-green underline underline-offset-2 hover:text-[#0f5a42]"
            >
              《隐私政策》
            </Link>
            。{" "}
            <Link
              href="/help"
              className="font-semibold text-green underline underline-offset-2 hover:text-[#0f5a42]"
            >
              第一次使用？查看使用帮助
            </Link>
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-green hover:underline"
          >
            <ArrowLeft aria-hidden="true" size={15} />
            返回公开首页
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
