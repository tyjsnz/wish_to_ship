-- 2026-12-31 M3: evidence, versioned five-dimension assessments, evidence idempotency target.
-- Design record: docs/adr/0005-m3-evidence-triage-and-assessment.md (ADR-0005).
-- Deferred intentionally: validation_activities, assigned_moderator_id, wish_relations, contact_share_*.

-- AlterTable
ALTER TABLE "idempotency_keys" ADD COLUMN "resource_id" UUID;

-- CreateTable
CREATE TABLE "evidence" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wish_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "evidence_type" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "consent_scope" TEXT NOT NULL DEFAULT 'private',
    "verification_status" TEXT NOT NULL DEFAULT 'unverified',
    "verified_by" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "source_label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opportunity_assessments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wish_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "problem_strength" JSONB NOT NULL,
    "evidence_quality" JSONB NOT NULL,
    "solution_gap" JSONB NOT NULL,
    "mvp_feasibility" JSONB NOT NULL,
    "sustainability" JSONB NOT NULL,
    "payment_intent_note" TEXT,
    "recommendation" TEXT NOT NULL,
    "overall_rationale" TEXT NOT NULL,
    "assessed_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "opportunity_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evidence_wish_id_evidence_type_created_at_idx" ON "evidence"("wish_id", "evidence_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "evidence_wish_id_evidence_type_consent_scope_verification_status_idx" ON "evidence"("wish_id", "evidence_type", "consent_scope", "verification_status");

-- CreateIndex
CREATE INDEX "evidence_actor_user_id_created_at_idx" ON "evidence"("actor_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "opportunity_assessments_wish_id_version_idx" ON "opportunity_assessments"("wish_id", "version" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "opportunity_assessments_wish_id_version_key" ON "opportunity_assessments"("wish_id", "version");

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_assessments" ADD CONSTRAINT "opportunity_assessments_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_assessments" ADD CONSTRAINT "opportunity_assessments_assessed_by_fkey" FOREIGN KEY ("assessed_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- M3 invariants that Prisma schema syntax cannot express.
-- actual_payment is NOT in the CHECK list: no payment evidence can be persisted before payments exist.
ALTER TABLE "evidence"
    ADD CONSTRAINT "evidence_type_check" CHECK ("evidence_type" IN ('problem_frequency', 'sample_offer', 'interview_opt_in', 'trial_opt_in', 'workflow_data', 'payment_intent', 'alternative_dissatisfaction', 'other')),
    ADD CONSTRAINT "evidence_summary_check" CHECK (char_length(btrim("summary")) BETWEEN 3 AND 4000),
    ADD CONSTRAINT "evidence_source_label_check" CHECK (char_length(btrim("source_label")) BETWEEN 1 AND 200),
    ADD CONSTRAINT "evidence_payload_object_check" CHECK (jsonb_typeof("payload") = 'object'),
    ADD CONSTRAINT "evidence_consent_scope_check" CHECK ("consent_scope" IN ('private', 'workspace', 'public')),
    ADD CONSTRAINT "evidence_verification_status_check" CHECK ("verification_status" IN ('unverified', 'verified', 'rejected')),
    ADD CONSTRAINT "evidence_verification_consistency_check" CHECK (
        ("verification_status" = 'unverified' AND "verified_by" IS NULL AND "verified_at" IS NULL)
        OR ("verification_status" IN ('verified', 'rejected') AND "verified_by" IS NOT NULL AND "verified_at" IS NOT NULL)
    );

-- Participation intents are deduplicated per (wish, actor, intent type); sample/interview/trial coexist.
CREATE UNIQUE INDEX "uq_evidence_participation_actor_type" ON "evidence"("wish_id", "actor_user_id", "evidence_type")
    WHERE "evidence_type" IN ('sample_offer', 'interview_opt_in', 'trial_opt_in', 'payment_intent');

ALTER TABLE "opportunity_assessments"
    ADD CONSTRAINT "opportunity_assessments_version_check" CHECK ("version" >= 1),
    ADD CONSTRAINT "opportunity_assessments_problem_strength_check" CHECK (
        jsonb_typeof("problem_strength") = 'object' AND "problem_strength" ? 'rating' AND "problem_strength" ? 'rationale' AND "problem_strength" ? 'evidenceRefs'
    ),
    ADD CONSTRAINT "opportunity_assessments_evidence_quality_check" CHECK (
        jsonb_typeof("evidence_quality") = 'object' AND "evidence_quality" ? 'rating' AND "evidence_quality" ? 'rationale' AND "evidence_quality" ? 'evidenceRefs'
    ),
    ADD CONSTRAINT "opportunity_assessments_solution_gap_check" CHECK (
        jsonb_typeof("solution_gap") = 'object' AND "solution_gap" ? 'rating' AND "solution_gap" ? 'rationale' AND "solution_gap" ? 'evidenceRefs'
    ),
    ADD CONSTRAINT "opportunity_assessments_mvp_feasibility_check" CHECK (
        jsonb_typeof("mvp_feasibility") = 'object' AND "mvp_feasibility" ? 'rating' AND "mvp_feasibility" ? 'rationale' AND "mvp_feasibility" ? 'evidenceRefs'
    ),
    ADD CONSTRAINT "opportunity_assessments_sustainability_check" CHECK (
        jsonb_typeof("sustainability") = 'object' AND "sustainability" ? 'rating' AND "sustainability" ? 'rationale' AND "sustainability" ? 'evidenceRefs'
    ),
    ADD CONSTRAINT "opportunity_assessments_payment_intent_note_check" CHECK ("payment_intent_note" IS NULL OR char_length("payment_intent_note") <= 2000),
    ADD CONSTRAINT "opportunity_assessments_recommendation_check" CHECK ("recommendation" IN ('continue_validation', 'ready_for_brief', 'not_now')),
    ADD CONSTRAINT "opportunity_assessments_overall_rationale_check" CHECK (char_length(btrim("overall_rationale")) BETWEEN 5 AND 5000);
