-- 2026-12-31 M5 (ADR-0007): tester authorizations, progress updates, deliveries,
-- trial feedback, in-app notifications and wish_status_history.metadata.

ALTER TABLE "wish_status_history"
    ADD COLUMN "metadata" JSONB NOT NULL DEFAULT '{}',
    ADD CONSTRAINT "wish_status_history_metadata_check" CHECK (jsonb_typeof("metadata") = 'object');

CREATE TABLE "wish_tester_authorizations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wish_id" UUID NOT NULL,
    "tester_user_id" UUID NOT NULL,
    "granted_by" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by" UUID,
    "revoke_reason" TEXT,
    CONSTRAINT "wish_tester_authorizations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "wish_tester_authorizations_revoked_consistency_check" CHECK (
        ("revoked_at" IS NULL AND "revoked_by" IS NULL)
        OR ("revoked_at" IS NOT NULL AND "revoked_by" IS NOT NULL)
    ),
    CONSTRAINT "wish_tester_authorizations_note_check" CHECK ("note" IS NULL OR char_length(btrim("note")) BETWEEN 1 AND 300),
    CONSTRAINT "wish_tester_authorizations_revoke_reason_check" CHECK (
        "revoke_reason" IS NULL OR char_length(btrim("revoke_reason")) BETWEEN 1 AND 500
    )
);

CREATE UNIQUE INDEX "wish_tester_authorizations_active_key"
    ON "wish_tester_authorizations"("wish_id", "tester_user_id")
    WHERE "revoked_at" IS NULL;
CREATE INDEX "wish_tester_authorizations_wish_id_granted_at_idx"
    ON "wish_tester_authorizations"("wish_id", "granted_at" DESC);
CREATE INDEX "wish_tester_authorizations_tester_user_id_idx"
    ON "wish_tester_authorizations"("tester_user_id");

CREATE TABLE "build_updates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "build_project_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "status_label" TEXT,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "build_updates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "build_updates_body_check" CHECK (char_length(btrim("body")) BETWEEN 5 AND 5000),
    CONSTRAINT "build_updates_status_label_check" CHECK (
        "status_label" IS NULL OR char_length(btrim("status_label")) BETWEEN 1 AND 80
    )
);

CREATE INDEX "build_updates_build_project_id_created_at_idx"
    ON "build_updates"("build_project_id", "created_at" DESC);

CREATE TABLE "deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "build_project_id" UUID NOT NULL,
    "submitted_by" UUID NOT NULL,
    "brief_version" INTEGER NOT NULL,
    "demo_url" TEXT,
    "release_url" TEXT,
    "source_url" TEXT,
    "documentation_url" TEXT,
    "summary" TEXT NOT NULL,
    "known_limitations" TEXT NOT NULL,
    "run_instructions" TEXT NOT NULL,
    "acceptance_results" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "reviewed_by" UUID,
    "review_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),
    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "deliveries_brief_version_check" CHECK ("brief_version" >= 1),
    CONSTRAINT "deliveries_status_check" CHECK ("status" IN ('submitted', 'accepted', 'changes_requested')),
    CONSTRAINT "deliveries_url_length_check" CHECK (
        ("demo_url" IS NULL OR char_length("demo_url") <= 500)
        AND ("release_url" IS NULL OR char_length("release_url") <= 500)
        AND ("source_url" IS NULL OR char_length("source_url") <= 500)
        AND ("documentation_url" IS NULL OR char_length("documentation_url") <= 500)
    ),
    CONSTRAINT "deliveries_has_address_check" CHECK ("demo_url" IS NOT NULL OR "release_url" IS NOT NULL),
    CONSTRAINT "deliveries_summary_check" CHECK (char_length(btrim("summary")) BETWEEN 20 AND 5000),
    CONSTRAINT "deliveries_known_limitations_check" CHECK (char_length(btrim("known_limitations")) BETWEEN 2 AND 3000),
    CONSTRAINT "deliveries_run_instructions_check" CHECK (char_length(btrim("run_instructions")) BETWEEN 2 AND 5000),
    CONSTRAINT "deliveries_acceptance_results_check" CHECK (jsonb_typeof("acceptance_results") = 'array'),
    CONSTRAINT "deliveries_review_consistency_check" CHECK (
        ("status" = 'submitted' AND "reviewed_by" IS NULL AND "reviewed_at" IS NULL)
        OR ("status" <> 'submitted' AND "reviewed_by" IS NOT NULL AND "reviewed_at" IS NOT NULL)
    ),
    CONSTRAINT "deliveries_review_note_check" CHECK (
        ("review_note" IS NULL AND "status" = 'accepted')
        OR ("status" = 'accepted' AND char_length("review_note") <= 3000)
        OR ("status" = 'changes_requested' AND char_length(btrim("review_note")) BETWEEN 10 AND 3000)
    )
);

CREATE INDEX "deliveries_build_project_id_created_at_idx"
    ON "deliveries"("build_project_id", "created_at" DESC);

CREATE TABLE "adoption_feedback" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "delivery_id" UUID NOT NULL,
    "wish_id" UUID NOT NULL,
    "submitted_by" UUID NOT NULL,
    "tester_basis" TEXT NOT NULL,
    "tester_authorization_id" UUID,
    "tried_product" BOOLEAN NOT NULL,
    "solved_core_problem" BOOLEAN NOT NULL,
    "continued_use_intent" TEXT NOT NULL,
    "feedback" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawal_reason" TEXT,
    CONSTRAINT "adoption_feedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "adoption_feedback_tester_basis_check" CHECK ("tester_basis" IN ('wish_owner', 'authorized_tester')),
    CONSTRAINT "adoption_feedback_basis_consistency_check" CHECK (
        ("tester_basis" = 'wish_owner' AND "tester_authorization_id" IS NULL)
        OR ("tester_basis" = 'authorized_tester' AND "tester_authorization_id" IS NOT NULL)
    ),
    CONSTRAINT "adoption_feedback_continued_use_intent_check" CHECK (
        "continued_use_intent" IN ('yes', 'maybe', 'no', 'not_applicable')
    ),
    CONSTRAINT "adoption_feedback_feedback_check" CHECK (char_length(btrim("feedback")) BETWEEN 10 AND 5000),
    CONSTRAINT "adoption_feedback_solved_requires_tried_check" CHECK (NOT ("solved_core_problem" AND NOT "tried_product")),
    CONSTRAINT "adoption_feedback_withdrawal_reason_check" CHECK (
        "withdrawal_reason" IS NULL OR char_length(btrim("withdrawal_reason")) BETWEEN 1 AND 500
    )
);

CREATE UNIQUE INDEX "adoption_feedback_active_key"
    ON "adoption_feedback"("delivery_id", "submitted_by")
    WHERE "withdrawn_at" IS NULL;
CREATE INDEX "adoption_feedback_wish_id_created_at_idx"
    ON "adoption_feedback"("wish_id", "created_at" DESC);
CREATE INDEX "adoption_feedback_delivery_id_idx"
    ON "adoption_feedback"("delivery_id");

CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_user_id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" UUID,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notifications_recipient_user_id_read_at_created_at_idx"
    ON "notifications"("recipient_user_id", "read_at", "created_at" DESC);

ALTER TABLE "wish_tester_authorizations" ADD CONSTRAINT "wish_tester_authorizations_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "wish_tester_authorizations" ADD CONSTRAINT "wish_tester_authorizations_tester_user_id_fkey" FOREIGN KEY ("tester_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "wish_tester_authorizations" ADD CONSTRAINT "wish_tester_authorizations_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "wish_tester_authorizations" ADD CONSTRAINT "wish_tester_authorizations_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "build_updates" ADD CONSTRAINT "build_updates_build_project_id_fkey" FOREIGN KEY ("build_project_id") REFERENCES "build_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "build_updates" ADD CONSTRAINT "build_updates_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_build_project_id_fkey" FOREIGN KEY ("build_project_id") REFERENCES "build_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "adoption_feedback" ADD CONSTRAINT "adoption_feedback_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "adoption_feedback" ADD CONSTRAINT "adoption_feedback_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adoption_feedback" ADD CONSTRAINT "adoption_feedback_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "adoption_feedback" ADD CONSTRAINT "adoption_feedback_tester_authorization_id_fkey" FOREIGN KEY ("tester_authorization_id") REFERENCES "wish_tester_authorizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
