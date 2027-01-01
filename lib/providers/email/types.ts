export type EmailKind =
  "auth_magic_link" | "workspace_invitation" | "notification";

export interface EmailMessage {
  kind: EmailKind;
  to: string;
  subject: string;
  text: string;
  metadata?: Record<string, string | null>;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}
