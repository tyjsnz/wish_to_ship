-- 2026-12-31 M4 (ADR-0006): Brief, its immutable versions, build applications and build projects.

CREATE TABLE "briefs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wish_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "current_version" INTEGER NOT NULL DEFAULT 0,
    "confirmed_version" INTEGER,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "briefs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "briefs_title_check" CHECK (char_length(btrim("title")) BETWEEN 2 AND 140),
    CONSTRAINT "briefs_status_check" CHECK ("status" IN ('draft', 'published', 'archived')),
    CONSTRAINT "briefs_visibility_check" CHECK ("visibility" IN ('private', 'public')),
    CONSTRAINT "briefs_current_version_check" CHECK ("current_version" >= 0),
    CONSTRAINT "briefs_confirmed_version_check" CHECK (
        "confirmed_version" IS NULL
        OR ("confirmed_version" >= 1 AND "confirmed_version" <= "current_version")
    ),
    CONSTRAINT "briefs_confirmed_consistency_check" CHECK (
        ("confirmed_version" IS NULL) = ("confirmed_at" IS NULL)
        AND ("confirmed_version" IS NULL) = ("confirmed_by" IS NULL)
    ),
    CONSTRAINT "briefs_published_requires_confirmed_public_check" CHECK (
        "status" <> 'published'
        OR (
            "visibility" = 'public'
            AND "confirmed_version" = "current_version"
            AND "confirmed_at" IS NOT NULL
        )
    ),
    CONSTRAINT "briefs_non_published_private_check" CHECK (
        "status" = 'published' OR "visibility" = 'private'
    )
);

CREATE UNIQUE INDEX "briefs_wish_id_key" ON "briefs"("wish_id");
CREATE INDEX "briefs_status_visibility_idx" ON "briefs"("status", "visibility");

CREATE TABLE "brief_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "brief_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "problem_context" TEXT NOT NULL,
    "target_users" TEXT NOT NULL,
    "goals" TEXT NOT NULL,
    "mvp_scope" JSONB NOT NULL DEFAULT '[]',
    "non_goals" JSONB NOT NULL DEFAULT '[]',
    "user_scenarios" JSONB NOT NULL DEFAULT '[]',
    "functional_requirements" JSONB NOT NULL DEFAULT '[]',
    "acceptance_criteria" JSONB NOT NULL DEFAULT '[]',
    "risks" JSONB NOT NULL DEFAULT '[]',
    "reference_links" JSONB NOT NULL DEFAULT '[]',
    "open_questions" JSONB NOT NULL DEFAULT '[]',
    "evidence_summary" JSONB NOT NULL DEFAULT '{}',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "brief_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "brief_versions_version_check" CHECK ("version" >= 1),
    CONSTRAINT "brief_versions_problem_context_check" CHECK (char_length(btrim("problem_context")) <= 4000),
    CONSTRAINT "brief_versions_target_users_check" CHECK (char_length(btrim("target_users")) <= 2000),
    CONSTRAINT "brief_versions_goals_check" CHECK (char_length(btrim("goals")) <= 2000),
    CONSTRAINT "brief_versions_arrays_check" CHECK (
        jsonb_typeof("mvp_scope") = 'array'
        AND jsonb_typeof("non_goals") = 'array'
        AND jsonb_typeof("user_scenarios") = 'array'
        AND jsonb_typeof("functional_requirements") = 'array'
        AND jsonb_typeof("acceptance_criteria") = 'array'
        AND jsonb_typeof("risks") = 'array'
        AND jsonb_typeof("reference_links") = 'array'
        AND jsonb_typeof("open_questions") = 'array'
    ),
    CONSTRAINT "brief_versions_evidence_summary_check" CHECK (jsonb_typeof("evidence_summary") = 'object')
);

CREATE UNIQUE INDEX "brief_versions_brief_id_version_key" ON "brief_versions"("brief_id", "version");

CREATE TABLE "build_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "brief_id" UUID NOT NULL,
    "applicant_user_id" UUID NOT NULL,
    "proposal" TEXT NOT NULL,
    "estimated_duration" TEXT,
    "portfolio_urls" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "decision_by" UUID,
    "decision_reason" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "build_applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "build_applications_status_check" CHECK ("status" IN ('pending', 'accepted', 'rejected', 'withdrawn')),
    CONSTRAINT "build_applications_proposal_check" CHECK (char_length(btrim("proposal")) BETWEEN 30 AND 5000),
    CONSTRAINT "build_applications_duration_check" CHECK ("estimated_duration" IS NULL OR char_length("estimated_duration") <= 120),
    CONSTRAINT "build_applications_portfolio_check" CHECK (jsonb_typeof("portfolio_urls") = 'array'),
    CONSTRAINT "build_applications_decided_consistency_check" CHECK (
        "status" = 'pending' OR ("decided_at" IS NOT NULL AND "decision_by" IS NOT NULL)
    ),
    CONSTRAINT "build_applications_decision_reason_check" CHECK (
        "decision_reason" IS NULL
        OR ("status" = 'rejected' AND char_length(btrim("decision_reason")) BETWEEN 2 AND 2000)
    )
);

CREATE UNIQUE INDEX "build_applications_brief_id_applicant_user_id_key" ON "build_applications"("brief_id", "applicant_user_id");
CREATE INDEX "build_applications_brief_id_status_created_at_idx" ON "build_applications"("brief_id", "status", "created_at" DESC);

CREATE TABLE "build_projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "brief_id" UUID NOT NULL,
    "application_id" UUID,
    "title" TEXT NOT NULL,
    "builder_user_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "build_projects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "build_projects_status_check" CHECK (
        "status" IN ('open', 'application_pending', 'in_progress', 'submitted', 'accepted', 'rejected', 'withdrawn', 'stalled', 'reopened', 'cancelled')
    ),
    CONSTRAINT "build_projects_title_check" CHECK (char_length(btrim("title")) BETWEEN 2 AND 140)
);

CREATE UNIQUE INDEX "build_projects_application_id_key" ON "build_projects"("application_id");
CREATE INDEX "build_projects_brief_id_status_created_at_idx" ON "build_projects"("brief_id", "status", "created_at" DESC);
CREATE INDEX "build_projects_builder_user_id_status_idx" ON "build_projects"("builder_user_id", "status");

CREATE TABLE "build_project_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "build_project_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "build_project_status_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "build_project_status_history_build_project_id_created_at_idx" ON "build_project_status_history"("build_project_id", "created_at" DESC);

ALTER TABLE "briefs" ADD CONSTRAINT "briefs_wish_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "brief_versions" ADD CONSTRAINT "brief_versions_brief_id_fkey" FOREIGN KEY ("brief_id") REFERENCES "briefs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "brief_versions" ADD CONSTRAINT "brief_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "build_applications" ADD CONSTRAINT "build_applications_brief_id_fkey" FOREIGN KEY ("brief_id") REFERENCES "briefs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "build_applications" ADD CONSTRAINT "build_applications_applicant_user_id_fkey" FOREIGN KEY ("applicant_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "build_applications" ADD CONSTRAINT "build_applications_decision_by_fkey" FOREIGN KEY ("decision_by") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "build_projects" ADD CONSTRAINT "build_projects_brief_id_fkey" FOREIGN KEY ("brief_id") REFERENCES "briefs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "build_projects" ADD CONSTRAINT "build_projects_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "build_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "build_projects" ADD CONSTRAINT "build_projects_builder_user_id_fkey" FOREIGN KEY ("builder_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "build_project_status_history" ADD CONSTRAINT "build_project_status_history_build_project_id_fkey" FOREIGN KEY ("build_project_id") REFERENCES "build_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "build_project_status_history" ADD CONSTRAINT "build_project_status_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
