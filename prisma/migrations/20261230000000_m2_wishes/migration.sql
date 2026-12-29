-- 2026-12-30 M2: public wish market, intake, consent, status history and idempotency.
-- Requires pgcrypto (M0) for gen_random_uuid(); adds pg_trgm for Chinese substring search (C-13).
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateTable
CREATE TABLE "wish_categories" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wish_categories_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "wishes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_ref" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "problem_statement" TEXT NOT NULL,
    "target_user" TEXT NOT NULL,
    "usage_scenario" TEXT NOT NULL,
    "occurrence_frequency" TEXT NOT NULL,
    "current_solution" TEXT NOT NULL,
    "expected_outcome" TEXT,
    "impact_description" TEXT,
    "category_key" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "owner_user_id" UUID NOT NULL,
    "workspace_id" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'direct',
    "public_consent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "wishes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wish_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wish_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_user_id" UUID,
    "reason" TEXT,
    "exception_approved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wish_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "wish_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wishes_public_ref_key" ON "wishes"("public_ref");

-- CreateIndex
CREATE UNIQUE INDEX "wishes_slug_key" ON "wishes"("slug");

-- CreateIndex
CREATE INDEX "wishes_owner_user_id_created_at_idx" ON "wishes"("owner_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "wishes_workspace_id_created_at_idx" ON "wishes"("workspace_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "wish_status_history_wish_id_created_at_idx" ON "wish_status_history"("wish_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idempotency_keys_created_at_idx" ON "idempotency_keys"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_actor_user_id_scope_key_hash_key" ON "idempotency_keys"("actor_user_id", "scope", "key_hash");

-- AddForeignKey
ALTER TABLE "wishes" ADD CONSTRAINT "wishes_category_key_fkey" FOREIGN KEY ("category_key") REFERENCES "wish_categories"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishes" ADD CONSTRAINT "wishes_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishes" ADD CONSTRAINT "wishes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wish_status_history" ADD CONSTRAINT "wish_status_history_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wish_status_history" ADD CONSTRAINT "wish_status_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- M2 invariants that Prisma schema syntax cannot express.
ALTER TABLE "wish_categories"
    ADD CONSTRAINT "wish_categories_key_check" CHECK ("key" ~ '^[a-z][a-z0-9_]{1,40}$'),
    ADD CONSTRAINT "wish_categories_label_check" CHECK (char_length(btrim("label")) BETWEEN 1 AND 40);

ALTER TABLE "wishes"
    ADD CONSTRAINT "wishes_public_ref_check" CHECK ("public_ref" ~ '^W-[A-Z0-9]{8}$'),
    ADD CONSTRAINT "wishes_slug_check" CHECK ("slug" ~ '^[a-z0-9]{18}$'),
    ADD CONSTRAINT "wishes_title_check" CHECK (char_length(btrim("title")) BETWEEN 5 AND 140),
    ADD CONSTRAINT "wishes_problem_statement_check" CHECK (char_length(btrim("problem_statement")) BETWEEN 20 AND 10000),
    ADD CONSTRAINT "wishes_target_user_check" CHECK (char_length(btrim("target_user")) BETWEEN 2 AND 300),
    ADD CONSTRAINT "wishes_usage_scenario_check" CHECK (char_length(btrim("usage_scenario")) BETWEEN 5 AND 2000),
    ADD CONSTRAINT "wishes_current_solution_check" CHECK (char_length(btrim("current_solution")) BETWEEN 2 AND 2000),
    ADD CONSTRAINT "wishes_expected_outcome_check" CHECK ("expected_outcome" IS NULL OR char_length("expected_outcome") <= 2000),
    ADD CONSTRAINT "wishes_impact_description_check" CHECK ("impact_description" IS NULL OR char_length("impact_description") <= 2000),
    ADD CONSTRAINT "wishes_tags_check" CHECK ("tags" IS NOT NULL AND cardinality("tags") <= 10),
    ADD CONSTRAINT "wishes_occurrence_frequency_check" CHECK ("occurrence_frequency" IN ('once', 'daily', 'weekly', 'monthly', 'unknown')),
    ADD CONSTRAINT "wishes_visibility_check" CHECK ("visibility" IN ('public', 'private')),
    ADD CONSTRAINT "wishes_status_check" CHECK ("status" IN ('draft', 'submitted', 'triage', 'needs_info', 'validating', 'validated', 'brief_draft', 'build_ready', 'building', 'shipped', 'adopted', 'not_now', 'archived')),
    ADD CONSTRAINT "wishes_source_type_check" CHECK ("source_type" IN ('direct', 'import', 'community', 'api')),
    ADD CONSTRAINT "wishes_public_consent_check" CHECK (("visibility" = 'public' AND "public_consent_at" IS NOT NULL) OR ("visibility" = 'private' AND "public_consent_at" IS NULL)),
    ADD CONSTRAINT "wishes_archive_consistency_check" CHECK (("status" = 'archived') = ("archived_at" IS NOT NULL));

ALTER TABLE "wish_status_history"
    ADD CONSTRAINT "wish_status_history_from_status_check" CHECK ("from_status" IS NULL OR "from_status" IN ('draft', 'submitted', 'triage', 'needs_info', 'validating', 'validated', 'brief_draft', 'build_ready', 'building', 'shipped', 'adopted', 'not_now', 'archived')),
    ADD CONSTRAINT "wish_status_history_to_status_check" CHECK ("to_status" IN ('draft', 'submitted', 'triage', 'needs_info', 'validating', 'validated', 'brief_draft', 'build_ready', 'building', 'shipped', 'adopted', 'not_now', 'archived')),
    ADD CONSTRAINT "wish_status_history_reason_check" CHECK ("reason" IS NULL OR char_length("reason") <= 500);

ALTER TABLE "idempotency_keys"
    ADD CONSTRAINT "idempotency_keys_scope_check" CHECK (char_length(btrim("scope")) BETWEEN 1 AND 80),
    ADD CONSTRAINT "idempotency_keys_key_hash_check" CHECK ("key_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "idempotency_keys_request_hash_check" CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

-- Public discovery partial indexes (filter visibility='public' AND archived_at IS NULL AND status <> 'archived').
CREATE INDEX "idx_wishes_public_created" ON "wishes" ("created_at" DESC, "id" DESC)
    WHERE "visibility" = 'public' AND "archived_at" IS NULL AND "status" <> 'archived';
CREATE INDEX "idx_wishes_public_updated" ON "wishes" ("updated_at" DESC, "created_at" DESC, "id" DESC)
    WHERE "visibility" = 'public' AND "archived_at" IS NULL AND "status" <> 'archived';
CREATE INDEX "idx_wishes_public_status_created" ON "wishes" ("status", "created_at" DESC, "id" DESC)
    WHERE "visibility" = 'public' AND "archived_at" IS NULL AND "status" <> 'archived';
CREATE INDEX "idx_wishes_category" ON "wishes" ("category_key") WHERE "category_key" IS NOT NULL;

-- GIN indexes: tag containment and pg_trgm substring search (C-13).
CREATE INDEX "idx_wishes_tags_gin" ON "wishes" USING GIN ("tags");
CREATE INDEX "idx_wishes_title_trgm" ON "wishes" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "idx_wishes_problem_trgm" ON "wishes" USING GIN ("problem_statement" gin_trgm_ops);
CREATE INDEX "idx_wishes_target_user_trgm" ON "wishes" USING GIN ("target_user" gin_trgm_ops);
CREATE INDEX "idx_wishes_scenario_trgm" ON "wishes" USING GIN ("usage_scenario" gin_trgm_ops);
