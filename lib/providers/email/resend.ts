import type { EmailMessage, EmailProvider } from "./types";

type FetchLike = (input: URL, init?: RequestInit) => Promise<Response>;

export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetcher: FetchLike = (input, init) => fetch(input, init),
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const response = await this.fetcher(
      new URL("https://api.resend.com/emails"),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      },
    );

    if (!response.ok) {
      // Never log a provider response body: it may echo recipient or content.
      throw new Error(`Email provider returned HTTP ${response.status}.`);
    }
  }
}
