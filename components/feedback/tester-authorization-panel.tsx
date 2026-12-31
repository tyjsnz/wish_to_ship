"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserCheck, UserMinus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { inputClassName, labelClassName } from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import type { TesterPanelView } from "@/modules/feedback/dto";

// 2026-12-31 M5 (ADR-0007 §2.3): manager-only tester authorization panel on the wish edit page.

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function errorMessages(error: unknown): string[] {
  if (error instanceof ApiClientError) {
    const messages = Object.values(error.fields).flat();
    if (messages.length > 0) return messages;
    return [error.message];
  }
  return [messageFromClientError(error)];
}

export function TesterAuthorizationPanel({
  wishId,
  panel,
  canAuthorize,
}: {
  wishId: string;
  panel: TesterPanelView;
  canAuthorize: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);

  async function authorize(userId: string) {
    setPendingKey(`grant:${userId}`);
    setErrors([]);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/testers`, {
        method: "POST",
        body: { userId, ...(note.trim() ? { note: note.trim() } : {}) },
      });
      setNote("");
      setSuccess("已授权该用户为测试者，对方会收到站内通知。");
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setPendingKey(null);
    }
  }

  async function revoke(testerId: string) {
    setPendingKey(`revoke:${testerId}`);
    setErrors([]);
    setSuccess(null);
    try {
      await apiRequest(`/api/v1/wishes/${wishId}/testers/${testerId}/revoke`, {
        method: "POST",
        body: revokeReason.trim() ? { reason: revokeReason.trim() } : {},
      });
      setRevokeReason("");
      setSuccess("已撤回该测试者的授权；已有反馈不受影响，仅不能提交新反馈。");
      router.refresh();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <section
      id="testers"
      aria-label="测试者授权"
      data-testid="tester-panel"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">测试者授权与试用反馈资格</h2>
        <Badge variant="green">仅需求负责人可管理</Badge>
      </div>
      <p className="mt-1 text-sm leading-6 text-muted">
        原始需求者默认具备测试者资格；其他已注册用户需由需求负责人授权。授权与撤回都会写入审计，撤回不追溯已有反馈。只有原始需求者或授权测试者可以提交有效试用反馈。
      </p>

      {errors.length > 0 ? (
        <Notice tone="error" className="mt-4">
          <ul className="space-y-1">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {success ? (
        <Notice tone="success" className="mt-4">
          {success}
        </Notice>
      ) : null}
      {!canAuthorize ? (
        <Notice tone="warning" className="mt-4">
          当前需求状态不允许授权测试者：需求进入「待建造」及之后且未归档时可以授权或撤回。
        </Notice>
      ) : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-bold">
            当前授权记录 · {panel.testers.length}
          </h3>
          <div className="mt-2 rounded-xl bg-paper/70 px-3 py-2 text-xs text-muted">
            原始需求者：{panel.owner.displayName}
            （默认具备测试者资格，无需授权）
          </div>
          {panel.testers.length === 0 ? (
            <p className="mt-3 text-sm text-muted">尚未授权任何测试者。</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {panel.testers.map((tester) => (
                <li
                  key={tester.id}
                  data-testid="tester-item"
                  className="rounded-[16px] border border-line p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">
                        {tester.displayName}
                      </span>
                      <Badge
                        variant={
                          tester.status === "active" ? "green" : "neutral"
                        }
                      >
                        {tester.status === "active" ? "有效授权" : "已撤回"}
                      </Badge>
                    </div>
                    {tester.status === "active" && canAuthorize ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-9 px-3 text-xs"
                        disabled={pendingKey === `revoke:${tester.id}`}
                        onClick={() => void revoke(tester.id)}
                      >
                        {pendingKey === `revoke:${tester.id}` ? (
                          <Loader2
                            aria-hidden="true"
                            size={14}
                            className="animate-spin"
                          />
                        ) : (
                          <UserMinus aria-hidden="true" size={14} />
                        )}
                        撤回授权
                      </Button>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    授权于 {formatDateTime(tester.grantedAt)}
                    {tester.revokedAt
                      ? ` · 撤回于 ${formatDateTime(tester.revokedAt)}`
                      : ""}
                    {tester.note ? ` · 备注：${tester.note}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {canAuthorize ? (
            <div className="mt-3">
              <label htmlFor="tester-revoke-reason" className={labelClassName}>
                撤回原因（可选，≤500 字符）
              </label>
              <input
                id="tester-revoke-reason"
                value={revokeReason}
                onChange={(event) => setRevokeReason(event.target.value)}
                maxLength={500}
                className={inputClassName}
                placeholder="撤回授权时会一并记录"
              />
            </div>
          ) : null}
        </div>

        <div>
          <h3 className="text-sm font-bold">
            可授权候选人 · {panel.candidates.length}
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted">
            候选人来自本需求「愿意试用（trial_opt_in）」证据的提交者，已排除原始需求者和当前有效授权者。
          </p>
          {canAuthorize ? (
            <div className="mt-3">
              <label htmlFor="tester-grant-note" className={labelClassName}>
                授权备注（可选，≤300 字符）
              </label>
              <input
                id="tester-grant-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={300}
                className={inputClassName}
                placeholder="例如：参与过访谈，熟悉该场景"
              />
            </div>
          ) : null}
          {panel.candidates.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              暂无候选人。可先在证据面板记录参与者的「愿意试用」证据，或在下方按用户
              ID 授权（接口支持已注册用户 ID）。
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {panel.candidates.map((candidate) => (
                <li
                  key={candidate.userId}
                  data-testid="tester-candidate"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-line p-3"
                >
                  <span className="text-sm font-semibold">
                    {candidate.displayName}
                  </span>
                  {canAuthorize ? (
                    <Button
                      type="button"
                      className="min-h-9 px-3 text-xs"
                      disabled={pendingKey === `grant:${candidate.userId}`}
                      onClick={() => void authorize(candidate.userId)}
                    >
                      {pendingKey === `grant:${candidate.userId}` ? (
                        <Loader2
                          aria-hidden="true"
                          size={14}
                          className="animate-spin"
                        />
                      ) : (
                        <UserCheck aria-hidden="true" size={14} />
                      )}
                      授权为测试者
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
