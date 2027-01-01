import type { ReactNode } from "react";
import Link from "next/link";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Badge } from "@/components/ui/badge";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_OPERATOR_NAME,
  LEGAL_OPERATOR_ROLE,
  LEGAL_VERSION,
} from "@/lib/legal/documents";
import type { Actor } from "@/modules/auth/types";

const linkClassName =
  "font-semibold text-green underline decoration-green/40 underline-offset-2 hover:text-[#0f5a42]";

export function LegalDocument({
  actor,
  title,
  intro,
  children,
}: {
  actor: Actor | null;
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader actor={actor} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-[900px] flex-1 px-4 py-8 sm:px-7 sm:py-12"
      >
        <header className="border-b border-line pb-8">
          <Badge variant="green">法律与规则</Badge>
          <h1 className="mt-4 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-7 text-muted">
            {intro}
          </p>
          <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs leading-6 text-muted">
            <div className="flex gap-1.5">
              <dt className="font-semibold text-ink">版本</dt>
              <dd>v{LEGAL_VERSION}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-semibold text-ink">生效日期</dt>
              <dd>{LEGAL_EFFECTIVE_DATE}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-semibold text-ink">运营方</dt>
              <dd>
                {LEGAL_OPERATOR_NAME}（{LEGAL_OPERATOR_ROLE}）
              </dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-semibold text-ink">联系方式</dt>
              <dd>
                <a
                  className={linkClassName}
                  href={`mailto:${LEGAL_CONTACT_EMAIL}`}
                >
                  {LEGAL_CONTACT_EMAIL}
                </a>
              </dd>
            </div>
          </dl>
        </header>

        <div className="mt-8 space-y-9 text-[15px] leading-7 text-muted">
          {children}
        </div>

        <aside className="mt-12 rounded-[22px] border border-line bg-paper p-5 text-sm leading-6 sm:p-6">
          <p className="font-bold text-ink">相关文档</p>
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
            本页文本据实描述 Wish to Ship
            当前提供的能力，不构成法律意见；正式对外上线前建议由运营方或律师复核。
          </p>
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id ? `${id}-title` : undefined}>
      <h2
        id={id ? `${id}-title` : undefined}
        className="text-xl font-bold tracking-[-0.02em] text-ink"
      >
        {title}
      </h2>
      <div className="mt-3 space-y-3 [&_a]:font-semibold [&_a]:text-green [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold [&_strong]:text-ink">
        {children}
      </div>
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-green">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

export { linkClassName };
