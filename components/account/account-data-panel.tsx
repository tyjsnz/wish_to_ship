"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { inputClassName, labelClassName } from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";

interface BlockedWorkspace {
  slug: string;
  name: string;
}

// 2027-01-01 C-14 (ADR-0009 §1.3–1.4): client controls for data export and
// account deletion. Server-side validation and rate limits remain authoritative.
export function AccountDataPanel({ email }: { email: string }) {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [blockedWorkspaces, setBlockedWorkspaces] = useState<
    BlockedWorkspace[]
  >([]);

  async function handleExport() {
    setExporting(true);
    setExportError(null);
    setExportSuccess(null);
    try {
      const data = await apiRequest<Record<string, unknown>>(
        "/api/v1/account/export",
        { method: "GET" },
      );
      const exportedAt =
        typeof data.exportedAt === "string"
          ? data.exportedAt
          : new Date().toISOString();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `wish-to-ship-export-${exportedAt.slice(0, 10)}.json`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportSuccess("已生成并开始下载 JSON 导出文件。");
    } catch (caught) {
      setExportError(messageFromClientError(caught, "导出失败，请稍后重试。"));
    } finally {
      setExporting(false);
    }
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleting(true);
    setDeleteError(null);
    setBlockedWorkspaces([]);
    try {
      await apiRequest<{ deleted: boolean }>("/api/v1/account/delete", {
        method: "POST",
        body: { confirmEmail },
      });
      router.replace("/");
      router.refresh();
    } catch (caught) {
      if (
        caught instanceof ApiClientError &&
        caught.code === "ACCOUNT_DELETION_BLOCKED"
      ) {
        const raw = caught.details.workspaces;
        const items = Array.isArray(raw) ? raw : [];
        setBlockedWorkspaces(
          items.filter(
            (item): item is BlockedWorkspace =>
              typeof item === "object" &&
              item !== null &&
              typeof (item as BlockedWorkspace).slug === "string" &&
              typeof (item as BlockedWorkspace).name === "string",
          ),
        );
      }
      setDeleteError(messageFromClientError(caught, "注销失败，请稍后重试。"));
      setDeleting(false);
    }
  }

  return (
    <>
      <section
        aria-labelledby="export-title"
        className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      >
        <h2 id="export-title" className="text-lg font-bold">
          导出我的数据
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          下载一份 JSON
          文件，包含你的账号资料、你提交或创建的内容、发给你的通知与通知邮件记录、你作为操作者的审计事件摘要。不包含他人个人信息、他人提交的内容、登录凭据、会话或令牌。
        </p>
        <div className="mt-4 space-y-3">
          {exportError ? <Notice tone="error">{exportError}</Notice> : null}
          {exportSuccess ? (
            <Notice tone="success">{exportSuccess}</Notice>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            onClick={handleExport}
            disabled={exporting}
          >
            {exporting ? (
              <Loader2 aria-hidden="true" size={17} className="animate-spin" />
            ) : (
              <Download aria-hidden="true" size={17} />
            )}
            {exporting ? "正在生成导出文件…" : "导出我的数据"}
          </Button>
          <p className="text-xs leading-5 text-muted">
            导出每小时最多 5 次。导出行为会写入你的审计记录。
          </p>
        </div>
      </section>

      <section
        aria-labelledby="delete-title"
        className="rounded-[22px] border border-red-200 bg-white p-5 sm:p-6"
      >
        <h2 id="delete-title" className="text-lg font-bold text-red-800">
          注销账号
        </h2>
        <div className="mt-2 space-y-2 text-sm leading-6 text-muted">
          <p>
            注销会立即生效且不可恢复：删除登录身份与会话，匿名化账号资料（邮箱替换为不可识别占位地址、显示名改为“已注销用户”），删除工作区成员关系、站内通知与通知邮件记录，并撤销你发出的未接受邀请。
          </p>
          <p>
            为维持已产生的承接、交付或反馈引用完整性，你创建的业务内容会保留并归属匿名化账号，公开内容可能继续以匿名方式显示。如不希望内容继续公开，请先到对应需求页将其转为私有或归档。
          </p>
          <p>
            注销后，原邮箱可以重新注册一个全新账号，但不会恢复旧账号的数据。若你仍是包含其他成员的工作区的所有者，需先转让所有权或移除其他成员。
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {deleteError ? <Notice tone="error">{deleteError}</Notice> : null}
          {blockedWorkspaces.length > 0 ? (
            <Notice tone="warning">
              <p className="font-semibold">以下工作区仍有其他成员：</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {blockedWorkspaces.map((workspace) => (
                  <li key={workspace.slug}>
                    <Link
                      href={`/workspaces/${workspace.slug}`}
                      className="font-semibold text-green underline underline-offset-2"
                    >
                      {workspace.name}
                    </Link>
                    （{workspace.slug}）
                  </li>
                ))}
              </ul>
            </Notice>
          ) : null}

          <form onSubmit={handleDelete} className="space-y-3">
            <div>
              <label htmlFor="confirm-email" className={labelClassName}>
                输入当前登录邮箱以确认注销
              </label>
              <input
                id="confirm-email"
                name="confirmEmail"
                type="email"
                autoComplete="email"
                required
                value={confirmEmail}
                onChange={(event) => setConfirmEmail(event.target.value)}
                disabled={deleting}
                className={inputClassName}
                placeholder={email}
                aria-describedby="confirm-email-hint"
              />
              <p id="confirm-email-hint" className="mt-1.5 text-xs text-muted">
                必须与当前账号邮箱（{email}）一致。注销每小时最多尝试 3 次。
              </p>
            </div>
            <Button
              type="submit"
              variant="secondary"
              disabled={deleting || confirmEmail.trim().length === 0}
              className="border-red-300 text-red-700 hover:bg-red-50"
            >
              {deleting ? (
                <Loader2
                  aria-hidden="true"
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <Trash2 aria-hidden="true" size={17} />
              )}
              {deleting ? "正在注销…" : "永久注销我的账号"}
            </Button>
          </form>
        </div>
      </section>
    </>
  );
}
