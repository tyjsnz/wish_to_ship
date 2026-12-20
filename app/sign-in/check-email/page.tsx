import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Notice } from "@/components/ui/notice";

export const metadata: Metadata = {
  title: "检查邮箱",
  robots: { index: false, follow: false },
};

export default function CheckEmailPage() {
  const localCaptureHint = process.env.NODE_ENV !== "production";

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={null} />
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-4 py-14 sm:px-7"
      >
        <section className="rounded-[24px] border border-line bg-white p-6 sm:p-10">
          <span className="inline-grid size-12 place-items-center rounded-2xl bg-green-soft text-green">
            <MailCheck aria-hidden="true" size={24} />
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-[-0.03em]">
            请检查你的邮箱
          </h1>
          <p className="mt-4 text-[15px] leading-7 text-muted">
            如果该邮箱可以登录，我们已经发送了一封带有一次性链接的邮件。打开链接后会回到你刚才的页面。
          </p>
          <Notice className="mt-6" tone="info">
            没有收到？请检查垃圾邮件，或稍等片刻后重新发送。链接只能使用一次，过期后需要重新登录。
          </Notice>
          {localCaptureHint ? (
            <Notice className="mt-4" tone="warning">
              本地开发/测试环境使用本地邮件捕获器，邮件保存在仓库的
              <code className="mx-1 rounded bg-white px-1.5 py-0.5 text-xs">
                .tmp/mail
              </code>
              目录，控制台不会打印登录链接。
            </Notice>
          ) : null}
          <Link
            href="/sign-in"
            className="mt-7 inline-flex items-center gap-1.5 text-sm font-semibold text-green hover:underline"
          >
            <ArrowLeft aria-hidden="true" size={15} />
            返回重新发送
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
