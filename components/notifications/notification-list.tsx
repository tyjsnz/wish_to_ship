"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import type { NotificationDto } from "@/modules/notification/service";

// 2026-12-31 M5 (ADR-0007 §5): in-app notification list with mark-as-read.

const TARGET_PREFIX: Record<string, string> = {
  wish: "/wishes/edit/",
  delivery: "/feedback/",
  build_project: "/builds/",
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export function NotificationList({
  items,
  unreadCount,
}: {
  items: NotificationDto[];
  unreadCount: number;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function markRead(notificationId: string) {
    setPendingId(notificationId);
    setError(null);
    try {
      await apiRequest(`/api/v1/notifications/${notificationId}/read`, {
        method: "POST",
        body: {},
      });
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : messageFromClientError(err),
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Bell aria-hidden="true" size={18} className="text-green" />
        <h1 className="text-2xl font-bold tracking-[-0.03em]">站内通知</h1>
        <Badge variant={unreadCount > 0 ? "lime" : "neutral"}>
          未读 {unreadCount} 条
        </Badge>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted">
        交付提交、审核结果、收到试用反馈、需求被采用与测试者授权会在这里通知你。
      </p>

      {error ? (
        <Notice tone="error" className="mt-4">
          {error}
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <div
          className="mt-6 rounded-card border border-dashed border-line bg-white p-8 text-sm text-muted sm:p-10"
          data-testid="notifications-empty"
        >
          暂无通知。
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((item) => {
            const targetHref =
              item.targetType && item.targetId && TARGET_PREFIX[item.targetType]
                ? `${TARGET_PREFIX[item.targetType]}${item.targetId}`
                : null;
            return (
              <li
                key={item.id}
                data-testid="notification-item"
                className={`rounded-[18px] border p-4 sm:p-5 ${
                  item.readAt
                    ? "border-line bg-white"
                    : "border-green/30 bg-green-soft/40"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.readAt ? <Badge variant="lime">未读</Badge> : null}
                    <h2 className="text-sm font-bold">{item.title}</h2>
                  </div>
                  <span className="text-xs text-muted">
                    {formatDateTime(item.createdAt)}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6">{item.body}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {targetHref ? (
                    <a
                      href={targetHref}
                      className="text-sm font-semibold text-green hover:underline"
                    >
                      查看相关页面
                    </a>
                  ) : null}
                  {!item.readAt ? (
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-9 px-3 text-xs"
                      disabled={pendingId === item.id}
                      onClick={() => void markRead(item.id)}
                    >
                      {pendingId === item.id ? (
                        <Loader2
                          aria-hidden="true"
                          size={14}
                          className="animate-spin"
                        />
                      ) : null}
                      标记为已读
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
