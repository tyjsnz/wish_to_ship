"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { Mail } from "lucide-react";

import { Button } from "@/components/ui/button";
import { inputClassName, labelClassName } from "@/components/ui/form-controls";
import { Notice } from "@/components/ui/notice";

export function SignInForm({
  callbackUrl,
  initialNotice,
}: {
  callbackUrl: string;
  initialNotice?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(initialNotice ?? null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const result = await signIn("nodemailer", {
        email: email.trim(),
        redirect: false,
        redirectTo: callbackUrl,
      });
      if (!result.ok || result.error) {
        setError("暂时无法发送登录链接，请检查邮箱地址或稍后重试。");
        setPending(false);
        return;
      }
      if (result.url) {
        window.location.replace(result.url);
        return;
      }
      window.location.replace("/sign-in/check-email");
    } catch {
      setError("暂时无法发送登录链接，请稍后重试。");
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate={false} className="space-y-5">
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div>
        <label htmlFor="sign-in-email" className={labelClassName}>
          邮箱地址
        </label>
        <input
          id="sign-in-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@example.com"
          className={inputClassName}
          aria-describedby="sign-in-email-hint"
        />
        <p
          id="sign-in-email-hint"
          className="mt-1.5 text-xs leading-5 text-muted"
        >
          我们会向这个邮箱发送一次性登录链接，不需要密码。
        </p>
      </div>
      <Button type="submit" disabled={pending} className="w-full">
        <Mail aria-hidden="true" size={17} />
        {pending ? "正在发送登录链接…" : "发送登录链接"}
      </Button>
    </form>
  );
}
