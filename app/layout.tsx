import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Wish to Ship — 从真实问题到被采用的产品",
    template: "%s · Wish to Ship",
  },
  description:
    "把具体问题、验证证据、可建造的 Brief 和真实试用连成一条可追溯的闭环。",
  applicationName: "Wish to Ship",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#173f33",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-lg bg-white px-4 py-3 font-semibold text-green focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:outline-2 focus:outline-green"
        >
          跳到主要内容
        </a>
        {children}
      </body>
    </html>
  );
}
