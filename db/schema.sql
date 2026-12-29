-- Wish-to-Ship PostgreSQL schema reference
-- The runtime ORM migration may adapt naming/types, but must preserve these constraints.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- 2026-12-30 M2 (C-13): trigram GIN indexes back Chinese substring ILIKE search.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT,
  is_platform_moderator BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  owner_user_id UUID NOT NULL REFERENCES app_users(id),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

CREATE TABLE workspace_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, user_id)
);

CREATE TABLE workspace_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  invited_by UUID NOT NULL REFERENCES app_users(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_by UUID REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2026-12-30 M2 (C-13): controlled category dictionary seeded idempotently by prisma/seed.ts.
CREATE TABLE wish_categories (
  key TEXT PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  sort_order INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Note: runtime M2 migration creates M2-owned columns only; contact_share_* and
-- assigned_moderator_id stay deferred to their owning milestones (see ADR-0004).
CREATE TABLE wishes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE CHECK (public_ref ~ '^W-[A-Z0-9]{8}$'),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]{18}$'),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 5 AND 140),
  problem_statement TEXT NOT NULL CHECK (char_length(btrim(problem_statement)) BETWEEN 20 AND 10000),
  target_user TEXT NOT NULL CHECK (char_length(btrim(target_user)) BETWEEN 2 AND 300),
  usage_scenario TEXT NOT NULL CHECK (char_length(btrim(usage_scenario)) BETWEEN 5 AND 2000),
  occurrence_frequency TEXT NOT NULL CHECK (occurrence_frequency IN ('once', 'daily', 'weekly', 'monthly', 'unknown')),
  -- 2026-12-30 C-01: current solution is required; "目前没有解决办法" is an explicit valid answer.
  current_solution TEXT NOT NULL CHECK (char_length(btrim(current_solution)) BETWEEN 2 AND 2000),
  expected_outcome TEXT CHECK (expected_outcome IS NULL OR char_length(expected_outcome) <= 2000),
  impact_description TEXT CHECK (impact_description IS NULL OR char_length(impact_description) <= 2000),
  category_key TEXT REFERENCES wish_categories(key) ON DELETE RESTRICT,
  tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN (
    'draft', 'submitted', 'triage', 'needs_info', 'validating', 'validated',
    'brief_draft', 'build_ready', 'building', 'shipped', 'adopted', 'not_now', 'archived'
  )),
  owner_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL DEFAULT 'direct' CHECK (source_type IN ('direct', 'import', 'community', 'api')),
  public_consent_at TIMESTAMPTZ,
  contact_share_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  contact_share_scope TEXT,
  assigned_moderator_id UUID REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ,
  -- 2026-12-30 C-07: private wishes must not retain current public consent.
  CHECK ((visibility = 'public' AND public_consent_at IS NOT NULL) OR (visibility = 'private' AND public_consent_at IS NULL)),
  CHECK ((status = 'archived') = (archived_at IS NOT NULL))
);

CREATE INDEX idx_wishes_public_discovery ON wishes (status, created_at DESC)
  WHERE visibility = 'public' AND archived_at IS NULL;
CREATE INDEX idx_wishes_public_created ON wishes (created_at DESC, id DESC)
  WHERE visibility = 'public' AND archived_at IS NULL AND status <> 'archived';
CREATE INDEX idx_wishes_public_updated ON wishes (updated_at DESC, created_at DESC, id DESC)
  WHERE visibility = 'public' AND archived_at IS NULL AND status <> 'archived';
CREATE INDEX idx_wishes_workspace_status ON wishes (workspace_id, status, updated_at DESC)
  WHERE archived_at IS NULL;
CREATE INDEX idx_wishes_owner ON wishes (owner_user_id, created_at DESC);
CREATE INDEX idx_wishes_category ON wishes (category_key) WHERE category_key IS NOT NULL;
CREATE INDEX idx_wishes_tags ON wishes USING GIN (tags);
-- 2026-12-30 C-13: to_tsvector('simple') fails to recall unspaced Chinese substrings;
-- use pg_trgm GIN indexes + escaped ILIKE substring matching instead.
CREATE INDEX idx_wishes_title_trgm ON wishes USING GIN (title gin_trgm_ops);
CREATE INDEX idx_wishes_problem_trgm ON wishes USING GIN (problem_statement gin_trgm_ops);
CREATE INDEX idx_wishes_target_user_trgm ON wishes USING GIN (target_user gin_trgm_ops);
CREATE INDEX idx_wishes_scenario_trgm ON wishes USING GIN (usage_scenario gin_trgm_ops);

-- 2026-12-30 M2 (C-12): hashed idempotency records for safe create retries.
CREATE TABLE idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (char_length(btrim(scope)) BETWEEN 1 AND 80),
  key_hash TEXT NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (actor_user_id, scope, key_hash)
);
CREATE INDEX idx_idempotency_keys_created_at ON idempotency_keys (created_at);

CREATE TABLE wish_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  from_status TEXT CHECK (from_status IS NULL OR from_status IN (
    'draft', 'submitted', 'triage', 'needs_info', 'validating', 'validated',
    'brief_draft', 'build_ready', 'building', 'shipped', 'adopted', 'not_now', 'archived'
  )),
  to_status TEXT NOT NULL CHECK (to_status IN (
    'draft', 'submitted', 'triage', 'needs_info', 'validating', 'validated',
    'brief_draft', 'build_ready', 'building', 'shipped', 'adopted', 'not_now', 'archived'
  )),
  -- 2026-12-30: actor_user_id RESTRICT + length/reason checks mirror M2 migration.
  actor_user_id UUID REFERENCES app_users(id) ON DELETE RESTRICT,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
  exception_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_wish_status_history ON wish_status_history (wish_id, created_at DESC);

CREATE TABLE wish_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  target_wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL CHECK (relation_type IN ('similar', 'duplicate_of', 'derived_from', 'related')),
  note TEXT,
  confirmed_by UUID REFERENCES app_users(id),
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_wish_id <> target_wish_id),
  UNIQUE (source_wish_id, target_wish_id, relation_type)
);

CREATE TABLE evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES app_users(id),
  evidence_type TEXT NOT NULL CHECK (evidence_type IN (
    'problem_frequency', 'sample_offer', 'interview_opt_in', 'trial_opt_in',
    'workflow_data', 'payment_intent', 'actual_payment', 'alternative_dissatisfaction', 'other'
  )),
  summary TEXT NOT NULL CHECK (char_length(summary) <= 4000),
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  consent_scope TEXT NOT NULL DEFAULT 'private' CHECK (consent_scope IN ('private', 'workspace', 'public')),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'rejected')),
  verified_by UUID REFERENCES app_users(id),
  verified_at TIMESTAMPTZ,
  source_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_evidence_wish_type ON evidence (wish_id, evidence_type, created_at DESC);

CREATE TABLE validation_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('interview', 'survey', 'sample_review', 'trial', 'alternative_research', 'other')),
  title TEXT NOT NULL,
  notes TEXT,
  outcome TEXT,
  activity_date TIMESTAMPTZ,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'workspace', 'public')),
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE opportunity_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  problem_strength JSONB NOT NULL DEFAULT '{}'::JSONB,
  evidence_quality JSONB NOT NULL DEFAULT '{}'::JSONB,
  solution_gap JSONB NOT NULL DEFAULT '{}'::JSONB,
  mvp_feasibility JSONB NOT NULL DEFAULT '{}'::JSONB,
  sustainability JSONB NOT NULL DEFAULT '{}'::JSONB,
  payment_intent_note TEXT,
  recommendation TEXT NOT NULL CHECK (recommendation IN ('continue_validation', 'ready_for_brief', 'not_now')),
  overall_rationale TEXT NOT NULL,
  assessed_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (wish_id, version)
);

CREATE TABLE briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'published', 'archived')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  current_version INTEGER NOT NULL DEFAULT 1,
  confirmed_by UUID REFERENCES app_users(id),
  confirmed_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_briefs_wish ON briefs (wish_id, updated_at DESC);

CREATE TABLE brief_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  problem_context TEXT NOT NULL,
  target_users TEXT NOT NULL,
  goals TEXT NOT NULL,
  mvp_scope JSONB NOT NULL DEFAULT '[]'::JSONB,
  non_goals JSONB NOT NULL DEFAULT '[]'::JSONB,
  user_scenarios JSONB NOT NULL DEFAULT '[]'::JSONB,
  functional_requirements JSONB NOT NULL DEFAULT '[]'::JSONB,
  acceptance_criteria JSONB NOT NULL DEFAULT '[]'::JSONB,
  risks JSONB NOT NULL DEFAULT '[]'::JSONB,
  evidence_summary JSONB NOT NULL DEFAULT '{}'::JSONB,
  open_questions JSONB NOT NULL DEFAULT '[]'::JSONB,
  generated_by TEXT NOT NULL DEFAULT 'human' CHECK (generated_by IN ('human', 'template', 'llm_assisted')),
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brief_id, version)
);

CREATE TABLE build_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  applicant_user_id UUID NOT NULL REFERENCES app_users(id),
  proposal TEXT NOT NULL,
  estimated_duration TEXT,
  portfolio_urls JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
  decision_by UUID REFERENCES app_users(id),
  decision_reason TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brief_id, applicant_user_id)
);
CREATE INDEX idx_build_applications_brief ON build_applications (brief_id, status, created_at DESC);

CREATE TABLE build_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  application_id UUID REFERENCES build_applications(id),
  title TEXT NOT NULL,
  builder_user_id UUID NOT NULL REFERENCES app_users(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN (
    'open', 'application_pending', 'in_progress', 'submitted', 'accepted', 'rejected',
    'withdrawn', 'stalled', 'reopened', 'cancelled'
  )),
  expected_delivery_at TIMESTAMPTZ,
  last_progress_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_build_projects_brief ON build_projects (brief_id, status, created_at DESC);
CREATE INDEX idx_build_projects_builder ON build_projects (builder_user_id, status, updated_at DESC);

CREATE TABLE build_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  build_project_id UUID NOT NULL REFERENCES build_projects(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES app_users(id),
  status_label TEXT,
  body TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'workspace' CHECK (visibility IN ('private', 'workspace', 'public')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  build_project_id UUID NOT NULL REFERENCES build_projects(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES app_users(id),
  demo_url TEXT,
  source_url TEXT,
  release_url TEXT,
  documentation_url TEXT,
  summary TEXT NOT NULL,
  known_limitations TEXT,
  acceptance_checklist JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'accepted', 'changes_requested', 'rejected')),
  reviewed_by UUID REFERENCES app_users(id),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);
CREATE INDEX idx_deliveries_project ON deliveries (build_project_id, created_at DESC);

CREATE TABLE adoption_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES app_users(id),
  is_authorized_tester BOOLEAN NOT NULL DEFAULT FALSE,
  tried_product BOOLEAN NOT NULL DEFAULT FALSE,
  solved_core_problem BOOLEAN NOT NULL,
  continued_use_intent TEXT NOT NULL CHECK (continued_use_intent IN ('yes', 'maybe', 'no', 'not_applicable')),
  feedback TEXT,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'workspace', 'public')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_adoption_feedback_wish ON adoption_feedback (wish_id, created_at DESC);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  target_type TEXT,
  target_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notifications_recipient ON notifications (recipient_user_id, read_at, created_at DESC);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES app_users(id),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  change_summary JSONB NOT NULL DEFAULT '{}'::JSONB,
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_entity ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_workspace ON audit_logs (workspace_id, created_at DESC);

-- Notes for application-layer enforcement:
-- 1) wishes.visibility='public' requires explicit consent (public_consent_at).
-- 2) Every private wish/evidence/brief/build query must enforce owner/workspace membership.
-- 3) Public serialization must use explicit DTO allowlists; never serialize ORM rows directly.
-- 4) Only authorized testers' positive adoption feedback can support transition to 'adopted'.
-- 5) actual_payment must not be created in MVP because payment processing is out of scope.
