import Link from "next/link";

import { LEGAL_DOCUMENTS } from "@/lib/legal/documents";

const legalLinks = [
  LEGAL_DOCUMENTS.privacy,
  LEGAL_DOCUMENTS.terms,
  LEGAL_DOCUMENTS.guidelines,
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1220px] flex-col gap-3 px-4 py-8 text-xs leading-6 text-muted sm:px-7">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p>Wish to Ship · 从真实问题到被采用的产品</p>
            <Link
              href="/help"
              className="font-semibold text-green underline decoration-green/40 underline-offset-2 transition-colors hover:text-[#0f5a42]"
            >
              使用帮助
            </Link>
          </div>
          <nav
            aria-label="法律与规则"
            className="flex flex-wrap gap-x-4 gap-y-1"
          >
            {legalLinks.map((doc) => (
              <Link
                key={doc.key}
                href={doc.path}
                className="font-semibold text-muted underline decoration-line underline-offset-2 transition-colors hover:text-green"
              >
                {doc.title}
              </Link>
            ))}
          </nav>
        </div>
        <p>页面不展示未经核实的市场统计或用户数据。</p>
      </div>
    </footer>
  );
}
