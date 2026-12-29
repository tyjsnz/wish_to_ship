"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, Globe2, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import type { WishVisibility } from "@/modules/wish/constants";
import type { WishPrivateDetail } from "@/modules/wish/dto";
import { PrivacyNotice } from "./privacy-notice";

// 2026-12-30 M2 (C-07): visibility changes never ride along with PATCH content edits.

export function VisibilityActions({
  wishId,
  visibility,
}: {
  wishId: string;
  visibility: WishVisibility;
}) {
  const router = useRouter();
  const [confirmPublicConsent, setConfirmPublicConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const target: WishVisibility = visibility === "public" ? "private" : "public";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest<{ wish: WishPrivateDetail }>(
        `/api/v1/wishes/${wishId}/visibility`,
        {
          method: "POST",
          body:
            target === "public"
              ? { visibility: "public", confirmPublicConsent }
              : { visibility: "private" },
        },
      );
      setConfirmPublicConsent(false);
      setSuccess(
        target === "public"
          ? "已设为公开：匿名访客现在可以通过公开链接访问该需求。"
          : "已转为私有：公开页面与公开列表已立即隐藏该需求（访问公开链接将返回 404）。",
      );
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiClientError && caught.status === 409) {
        router.refresh();
      }
      setError(messageFromClientError(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="可见性设置"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-lg font-bold">可见性设置</h2>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        当前状态：
        <strong className="text-ink">
          {visibility === "public"
            ? "公开（出现在公开市场）"
            : "私有（不进入公开市场）"}
        </strong>
      </p>

      <div className="mt-4 space-y-4">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        <PrivacyNotice visibility={target} />

        <form onSubmit={handleSubmit} className="space-y-4">
          {target === "public" ? (
            <div className="rounded-xl border border-line bg-paper p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={confirmPublicConsent}
                  onChange={(event) =>
                    setConfirmPublicConsent(event.target.checked)
                  }
                  disabled={pending}
                  className="mt-1 size-4 shrink-0 accent-green"
                />
                <span className="text-sm leading-6 font-semibold">
                  我已核对公开字段（不含邮箱与工作区私密信息），确认授权公开该需求。
                </span>
              </label>
            </div>
          ) : null}

          <Button
            type="submit"
            variant={target === "public" ? "primary" : "secondary"}
            disabled={pending || (target === "public" && !confirmPublicConsent)}
          >
            {pending ? (
              <Loader2 aria-hidden="true" size={17} className="animate-spin" />
            ) : target === "public" ? (
              <Globe2 aria-hidden="true" size={17} />
            ) : (
              <EyeOff aria-hidden="true" size={17} />
            )}
            {target === "public" ? "公开此需求" : "转为私有并立即下架"}
          </Button>
        </form>
      </div>
    </section>
  );
}
