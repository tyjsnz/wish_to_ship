"use client";

import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-screen w-full max-w-[760px] flex-col justify-center px-6 py-20"
    >
      <p className="font-mono text-sm font-semibold text-green">ERROR</p>
      <h1 className="mt-4 text-4xl font-bold tracking-[-0.04em]">
        页面暂时无法打开
      </h1>
      <p className="mt-4 text-[15px] leading-7 text-muted">
        请稍后重试。如果问题持续出现，可以向维护者提供下面的追踪编号。
      </p>
      {error.digest ? (
        <p className="mt-3 font-mono text-xs text-muted">
          追踪编号：{error.digest}
        </p>
      ) : null}
      <div className="mt-7">
        <Button variant="primary" onClick={reset}>
          <RotateCcw aria-hidden="true" size={17} />
          重试
        </Button>
      </div>
    </main>
  );
}
