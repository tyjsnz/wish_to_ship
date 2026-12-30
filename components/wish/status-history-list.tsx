import { WISH_STATUS_LABELS } from "@/modules/wish/constants";
import type { WishStatusHistoryItem } from "@/modules/wish/dto";

// 2026-12-31: shared status history list (private readers and public moderators).

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export function StatusHistoryList({
  history,
}: {
  history: WishStatusHistoryItem[];
}) {
  return (
    <section
      aria-label="状态历史"
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="text-lg font-bold">状态历史</h2>
      <p className="mt-1.5 text-xs leading-5 text-muted">
        记录每一次受控流转的操作者、时间与原因；仅对有权查看此需求详情的人展示。
      </p>
      {history.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line bg-paper p-3 text-xs text-muted">
          暂无状态变更记录。
        </p>
      ) : (
        <ol className="mt-4 space-y-3">
          {history.map((entry) => (
            <li
              key={entry.id}
              className="rounded-xl border border-line bg-paper p-3 text-xs leading-5"
            >
              <p className="font-semibold text-ink">
                {entry.fromStatus
                  ? `${WISH_STATUS_LABELS[entry.fromStatus]} → `
                  : "创建 → "}
                {WISH_STATUS_LABELS[entry.toStatus]}
                {entry.exceptionApproved ? "（例外放行）" : ""}
              </p>
              <p className="mt-1 text-muted">
                {formatDateTime(entry.createdAt)}
              </p>
              {entry.reason ? (
                <p className="mt-1.5 break-words text-muted">
                  原因：{entry.reason}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
