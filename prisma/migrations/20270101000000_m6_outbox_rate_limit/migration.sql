-- M6 (ADR-0008): durable notification email outbox + fixed-window rate limit counters.

CREATE TABLE "email_outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_type" TEXT NOT NULL,
    "recipient_user_id" UUID NOT NULL,
    "recipient_email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body_text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "email_outbox_status_check" CHECK ("status" IN ('pending', 'sent', 'failed')),
    CONSTRAINT "email_outbox_attempts_check" CHECK ("attempts" >= 0 AND "max_attempts" > 0 AND "attempts" <= "max_attempts"),
    CONSTRAINT "email_outbox_subject_check" CHECK (char_length("subject") BETWEEN 1 AND 200),
    CONSTRAINT "email_outbox_recipient_email_check" CHECK (char_length("recipient_email") >= 3),
    CONSTRAINT "email_outbox_dedupe_key_check" CHECK (char_length("dedupe_key") BETWEEN 1 AND 200),
    CONSTRAINT "email_outbox_body_check" CHECK (char_length("body_text") BETWEEN 1 AND 5000),
    CONSTRAINT "email_outbox_sent_check" CHECK ((("status" = 'sent') = ("sent_at" IS NOT NULL)))
);

CREATE UNIQUE INDEX "email_outbox_dedupe_key_key" ON "email_outbox"("dedupe_key");
CREATE INDEX "email_outbox_status_next_attempt_at_idx" ON "email_outbox"("status", "next_attempt_at");
CREATE INDEX "email_outbox_recipient_user_id_idx" ON "email_outbox"("recipient_user_id");

ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_recipient_user_id_fkey"
    FOREIGN KEY ("recipient_user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "rate_limit_counters" (
    "bucket_key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(6) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rate_limit_counters_pkey" PRIMARY KEY ("bucket_key", "window_start"),
    CONSTRAINT "rate_limit_counters_count_check" CHECK ("count" >= 0),
    CONSTRAINT "rate_limit_counters_bucket_key_check" CHECK (char_length("bucket_key") BETWEEN 1 AND 200)
);

CREATE INDEX "rate_limit_counters_window_start_idx" ON "rate_limit_counters"("window_start");
