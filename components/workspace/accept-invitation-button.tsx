"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";

interface AcceptedResponse {
  accepted: {
    workspaceSlug: string;
    workspaceName: string;
    role: "admin" | "member";
  };
}

export function AcceptInvitationButton({ token }: { token: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setPending(true);
    setError(null);
    try {
      const response = await apiRequest<AcceptedResponse>(
        `/api/v1/workspace-invitations/${encodeURIComponent(token)}/accept`,
        { method: "POST", body: {} },
      );
      router.push(`/workspaces/${response.accepted.workspaceSlug}`);
      router.refresh();
    } catch (caught) {
      if (
        caught instanceof ApiClientError &&
        (caught.code === "INVITATION_NOT_PENDING" ||
          caught.code === "INVITATION_EXPIRED")
      ) {
        router.refresh();
      }
      setError(messageFromClientError(caught));
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button type="button" onClick={accept} disabled={pending}>
        {pending ? "正在接受邀请…" : "接受邀请并进入工作区"}
      </Button>
    </div>
  );
}
