"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Archive, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  fieldHintClassName,
  labelClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import { apiRequest, messageFromClientError } from "@/lib/http/client";
import { WISH_LIMITS } from "@/modules/wish/constants";
import type { WishPrivateDetail } from "@/modules/wish/dto";

// 2026-12-30 M2: archive is the only M2 lifecycle transition (submitted -> archived).

export function ArchiveWishButton({ wishId }: { wishId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleArchive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await apiRequest<{ wish: WishPrivateDetail }>(
        `/api/v1/wishes/${wishId}/archive`,
        {
          method: "POST",
          body: reason.trim() ? { reason: reason.trim() } : {},
        },
      );
      setConfirming(false);
      router.refresh();
    } catch (caught) {
      setError(messageFromClientError(caught));
      router.refresh();
      setPending(false);
    }
  }

  return (
    <section
      aria-label="归档需求"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-lg font-bold">归档需求</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        归档后需求立即从公开市场下架，不能继续编辑或修改可见性；历史记录与审计日志会保留。归档后可在「推进状态与机会评估」中由需求创建者或工作区
        Owner / Admin 填写原因恢复至「分诊中」。
      </p>

      {error ? (
        <Notice tone="error" className="mt-4">
          {error}
        </Notice>
      ) : null}

      {!confirming ? (
        <Button
          type="button"
          variant="secondary"
          className="mt-4"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          <Archive aria-hidden="true" size={16} />
          归档此需求…
        </Button>
      ) : (
        <form onSubmit={handleArchive} className="mt-4 space-y-4">
          <div>
            <label htmlFor="archive-reason" className={labelClassName}>
              归档原因 <span className="font-normal text-muted">（可选）</span>
            </label>
            <textarea
              id="archive-reason"
              rows={3}
              maxLength={WISH_LIMITS.archiveReasonMax}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={pending}
              aria-describedby="archive-reason-hint"
              className={textareaClassName}
              placeholder="例如：问题已通过内部脚本解决，暂时不需要外部协助"
            />
            <p id="archive-reason-hint" className={fieldHintClassName}>
              最多 {WISH_LIMITS.archiveReasonMax}{" "}
              字，会写入状态历史；不会出现在公开页面。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? (
                <Loader2
                  aria-hidden="true"
                  size={16}
                  className="animate-spin"
                />
              ) : (
                <Archive aria-hidden="true" size={16} />
              )}
              {pending ? "正在归档…" : "确认归档"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                setError(null);
              }}
            >
              取消
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
