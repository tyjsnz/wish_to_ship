"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  fieldErrorClassName,
  fieldHintClassName,
  inputClassName,
  labelClassName,
  textareaClassName,
} from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";
import {
  apiRequest,
  ApiClientError,
  messageFromClientError,
} from "@/lib/http/client";
import type { WorkspaceView } from "@/modules/workspace/dto";

export function CreateWorkspaceForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});

    try {
      const response = await apiRequest<{ workspace: WorkspaceView }>(
        "/api/v1/workspaces",
        {
          method: "POST",
          body: {
            name,
            slug,
            description: description.trim() || undefined,
          },
        },
      );
      router.push(`/workspaces/${response.workspace.slug}`);
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        setFieldErrors(caught.fields);
      }
      setError(messageFromClientError(caught));
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[22px] border border-line bg-white p-5 sm:p-6"
      aria-labelledby="create-workspace-title"
    >
      <h2 id="create-workspace-title" className="text-lg font-bold">
        创建工作区
      </h2>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        创建者会自动成为这个私有工作区的唯一 Owner。
      </p>
      {error ? (
        <Notice tone="error" className="mt-4">
          {error}
        </Notice>
      ) : null}
      <div className="mt-5 space-y-4">
        <div>
          <label htmlFor="workspace-name" className={labelClassName}>
            工作区名称
          </label>
          <input
            id="workspace-name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            autoComplete="organization"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClassName}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={
              fieldErrors.name ? "workspace-name-error" : undefined
            }
            placeholder="例如：产品验证小组"
          />
          {fieldErrors.name ? (
            <p id="workspace-name-error" className={fieldErrorClassName}>
              {fieldErrors.name[0]}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="workspace-slug" className={labelClassName}>
            工作区标识
          </label>
          <input
            id="workspace-slug"
            name="slug"
            required
            minLength={2}
            maxLength={49}
            pattern="[a-z0-9][a-z0-9-]{1,48}"
            autoCapitalize="none"
            spellCheck={false}
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            className={inputClassName}
            aria-invalid={Boolean(fieldErrors.slug)}
            aria-describedby={
              fieldErrors.slug
                ? "workspace-slug-hint workspace-slug-error"
                : "workspace-slug-hint"
            }
            placeholder="product-lab"
          />
          <p id="workspace-slug-hint" className={fieldHintClassName}>
            用于工作区 URL，只能使用小写字母、数字和连字符。
          </p>
          {fieldErrors.slug ? (
            <p id="workspace-slug-error" className={fieldErrorClassName}>
              {fieldErrors.slug[0]}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="workspace-description" className={labelClassName}>
            简介 <span className="font-normal text-muted">（可选）</span>
          </label>
          <textarea
            id="workspace-description"
            name="description"
            maxLength={1000}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={textareaClassName}
            aria-invalid={Boolean(fieldErrors.description)}
            aria-describedby={
              fieldErrors.description
                ? "workspace-description-error"
                : undefined
            }
            placeholder="这个工作区将要验证什么方向的问题？"
          />
          {fieldErrors.description ? (
            <p id="workspace-description-error" className={fieldErrorClassName}>
              {fieldErrors.description[0]}
            </p>
          ) : null}
        </div>
      </div>
      <Button type="submit" disabled={pending} className="mt-5 w-full">
        <Plus aria-hidden="true" size={17} />
        {pending ? "正在创建工作区…" : "创建工作区"}
      </Button>
    </form>
  );
}
