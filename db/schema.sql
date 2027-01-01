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
-- assigned_moderator_id stay deferred (assigned_moderator_id also deferred past M3 per ADR-0005).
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
  -- 2026-12-31 M3 (ADR-0005): polymorphic target id (e.g. evidence.id when scope='evidence.create');
  -- no cross-table FK, cleaned via wish_id ON DELETE CASCADE.
  resource_id UUID,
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
  -- 2026-12-31 M5 (ADR-0007): adoption / aggregate-transition metadata, always a JSON object.
  metadata JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_wish_status_history ON wish_status_history (wish_id, created_at DESC);

-- Note: wish_relations (merge/similarity) is P1 and NOT created in M3 (see ADR-0005).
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

-- 2026-12-31 M3 (ADR-0005): Evidence tightened for authenticated actors, required source label,
-- 8 MVP types (actual_payment disabled before payments), verification consistency, participation dedupe.
CREATE TABLE evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN (
    'problem_frequency', 'sample_offer', 'interview_opt_in', 'trial_opt_in',
    'workflow_data', 'payment_intent', 'alternative_dissatisfaction', 'other'
  )),
  summary TEXT NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 3 AND 4000),
  payload JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(payload) = 'object'),
  consent_scope TEXT NOT NULL DEFAULT 'private' CHECK (consent_scope IN ('private', 'workspace', 'public')),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'rejected')),
  verified_by UUID REFERENCES app_users(id) ON DELETE RESTRICT,
  verified_at TIMESTAMPTZ,
  source_label TEXT NOT NULL CHECK (char_length(btrim(source_label)) BETWEEN 1 AND 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (verification_status = 'unverified' AND verified_by IS NULL AND verified_at IS NULL)
    OR (verification_status IN ('verified', 'rejected') AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
  )
);
CREATE INDEX idx_evidence_wish_type ON evidence (wish_id, evidence_type, created_at DESC);
CREATE INDEX idx_evidence_public_summary ON evidence (wish_id, evidence_type, consent_scope, verification_status);
CREATE INDEX idx_evidence_actor_created ON evidence (actor_user_id, created_at DESC);
-- Same user can submit sample/interview/trial intents independently, but never duplicates of the same intent type.
CREATE UNIQUE INDEX uq_evidence_participation_actor_type
  ON evidence (wish_id, actor_user_id, evidence_type)
  WHERE evidence_type IN ('sample_offer', 'interview_opt_in', 'trial_opt_in', 'payment_intent');

-- Note: validation_activities is intentionally NOT created in M3 (ADR-0005); manual validation
-- checklists are carried by controlled statuses, evidence records, transition reasons and assessments.

CREATE TABLE opportunity_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  -- JSONB inner keys are camelCase and mirror AssessmentDimension DTO (rating/rationale/evidenceRefs).
  problem_strength JSONB NOT NULL CHECK (
    jsonb_typeof(problem_strength) = 'object' AND problem_strength ? 'rating' AND problem_strength ? 'rationale' AND problem_strength ? 'evidenceRefs'
  ),
  evidence_quality JSONB NOT NULL CHECK (
    jsonb_typeof(evidence_quality) = 'object' AND evidence_quality ? 'rating' AND evidence_quality ? 'rationale' AND evidence_quality ? 'evidenceRefs'
  ),
  solution_gap JSONB NOT NULL CHECK (
    jsonb_typeof(solution_gap) = 'object' AND solution_gap ? 'rating' AND solution_gap ? 'rationale' AND solution_gap ? 'evidenceRefs'
  ),
  mvp_feasibility JSONB NOT NULL CHECK (
    jsonb_typeof(mvp_feasibility) = 'object' AND mvp_feasibility ? 'rating' AND mvp_feasibility ? 'rationale' AND mvp_feasibility ? 'evidenceRefs'
  ),
  sustainability JSONB NOT NULL CHECK (
    jsonb_typeof(sustainability) = 'object' AND sustainability ? 'rating' AND sustainability ? 'rationale' AND sustainability ? 'evidenceRefs'
  ),
  payment_intent_note TEXT CHECK (payment_intent_note IS NULL OR char_length(payment_intent_note) <= 2000),
  recommendation TEXT NOT NULL CHECK (recommendation IN ('continue_validation', 'ready_for_brief', 'not_now')),
  overall_rationale TEXT NOT NULL CHECK (char_length(btrim(overall_rationale)) BETWEEN 5 AND 5000),
  assessed_by UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (wish_id, version)
);
CREATE INDEX idx_opportunity_assessments_wish ON opportunity_assessments (wish_id, version DESC);

-- 2026-12-31 M4 (ADR-0006): Brief, immutable versions, build applications, build projects.
-- briefs: one Brief per Wish (unique wish_id). Non-published Briefs are always private.
CREATE TABLE briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL UNIQUE REFERENCES wishes(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 140),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  current_version INTEGER NOT NULL DEFAULT 0 CHECK (current_version >= 0),
  confirmed_version INTEGER,
  confirmed_by UUID REFERENCES app_users(id),
  confirmed_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    confirmed_version IS NULL
    OR (confirmed_version >= 1 AND confirmed_version <= current_version)
  ),
  CHECK (
    (confirmed_version IS NULL) = (confirmed_at IS NULL)
    AND (confirmed_version IS NULL) = (confirmed_by IS NULL)
  ),
  CHECK (
    status <> 'published'
    OR (visibility = 'public' AND confirmed_version = current_version AND confirmed_at IS NOT NULL)
  ),
  CHECK (status = 'published' OR visibility = 'private')
);
CREATE INDEX idx_briefs_status_visibility ON briefs (status, visibility);

-- brief_versions: immutable snapshots; current_version points at the latest snapshot.
CREATE TABLE brief_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  problem_context TEXT NOT NULL CHECK (char_length(btrim(problem_context)) <= 4000),
  target_users TEXT NOT NULL CHECK (char_length(btrim(target_users)) <= 2000),
  goals TEXT NOT NULL CHECK (char_length(btrim(goals)) <= 2000),
  mvp_scope JSONB NOT NULL DEFAULT '[]'::JSONB,
  non_goals JSONB NOT NULL DEFAULT '[]'::JSONB,
  user_scenarios JSONB NOT NULL DEFAULT '[]'::JSONB,
  functional_requirements JSONB NOT NULL DEFAULT '[]'::JSONB,
  acceptance_criteria JSONB NOT NULL DEFAULT '[]'::JSONB,
  risks JSONB NOT NULL DEFAULT '[]'::JSONB,
  reference_links JSONB NOT NULL DEFAULT '[]'::JSONB,
  open_questions JSONB NOT NULL DEFAULT '[]'::JSONB,
  evidence_summary JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    jsonb_typeof(mvp_scope) = 'array'
    AND jsonb_typeof(non_goals) = 'array'
    AND jsonb_typeof(user_scenarios) = 'array'
    AND jsonb_typeof(functional_requirements) = 'array'
    AND jsonb_typeof(acceptance_criteria) = 'array'
    AND jsonb_typeof(risks) = 'array'
    AND jsonb_typeof(reference_links) = 'array'
    AND jsonb_typeof(open_questions) = 'array'
  ),
  CHECK (jsonb_typeof(evidence_summary) = 'object'),
  UNIQUE (brief_id, version)
);

CREATE TABLE build_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  applicant_user_id UUID NOT NULL REFERENCES app_users(id),
  proposal TEXT NOT NULL CHECK (char_length(btrim(proposal)) BETWEEN 30 AND 5000),
  estimated_duration TEXT CHECK (estimated_duration IS NULL OR char_length(estimated_duration) <= 120),
  portfolio_urls JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(portfolio_urls) = 'array'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
  decision_by UUID REFERENCES app_users(id),
  decision_reason TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status = 'pending' OR (decided_at IS NOT NULL AND decision_by IS NOT NULL)),
  CHECK (
    decision_reason IS NULL
    OR (status = 'rejected' AND char_length(btrim(decision_reason)) BETWEEN 2 AND 2000)
  ),
  UNIQUE (brief_id, applicant_user_id)
);
CREATE INDEX idx_build_applications_brief ON build_applications (brief_id, status, created_at DESC);

-- build_projects: created only when an owner accepts an application (status starts at in_progress).
CREATE TABLE build_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  application_id UUID UNIQUE REFERENCES build_applications(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 140),
  builder_user_id UUID NOT NULL REFERENCES app_users(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN (
    'open', 'application_pending', 'in_progress', 'submitted', 'accepted', 'rejected',
    'withdrawn', 'stalled', 'reopened', 'cancelled'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_build_projects_brief ON build_projects (brief_id, status, created_at DESC);
CREATE INDEX idx_build_projects_builder ON build_projects (builder_user_id, status);

CREATE TABLE build_project_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  build_project_id UUID NOT NULL REFERENCES build_projects(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_user_id UUID NOT NULL REFERENCES app_users(id),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_build_project_status_history_project ON build_project_status_history (build_project_id, created_at DESC);

-- 2026-12-31 M5 (ADR-0007): tester authorizations, progress updates, deliveries, trial feedback
-- and in-app notifications. The Wish owner is implicitly qualified (no row); everyone else is
-- authorized by a Wish manager and revoked with a soft flag that never purges history.
CREATE TABLE wish_tester_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  tester_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  granted_by UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  note TEXT CHECK (note IS NULL OR char_length(btrim(note)) BETWEEN 1 AND 300),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES app_users(id) ON DELETE RESTRICT,
  revoke_reason TEXT CHECK (revoke_reason IS NULL OR char_length(btrim(revoke_reason)) BETWEEN 1 AND 500),
  CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL)
    OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL)
  )
);
-- At most one active (non-revoked) authorization per Wish and tester.
CREATE UNIQUE INDEX wish_tester_authorizations_active_key
  ON wish_tester_authorizations (wish_id, tester_user_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_wish_tester_authorizations_wish ON wish_tester_authorizations (wish_id, granted_at DESC);
CREATE INDEX idx_wish_tester_authorizations_tester ON wish_tester_authorizations (tester_user_id);

CREATE TABLE build_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  build_project_id UUID NOT NULL REFERENCES build_projects(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  status_label TEXT CHECK (status_label IS NULL OR char_length(btrim(status_label)) BETWEEN 1 AND 80),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 5 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_build_updates_project ON build_updates (build_project_id, created_at DESC);

CREATE TABLE deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  build_project_id UUID NOT NULL REFERENCES build_projects(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  brief_version INTEGER NOT NULL CHECK (brief_version >= 1),
  demo_url TEXT CHECK (demo_url IS NULL OR char_length(demo_url) <= 500),
  release_url TEXT CHECK (release_url IS NULL OR char_length(release_url) <= 500),
  source_url TEXT CHECK (source_url IS NULL OR char_length(source_url) <= 500),
  documentation_url TEXT CHECK (documentation_url IS NULL OR char_length(documentation_url) <= 500),
  summary TEXT NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 20 AND 5000),
  known_limitations TEXT NOT NULL CHECK (char_length(btrim(known_limitations)) BETWEEN 2 AND 3000),
  run_instructions TEXT NOT NULL CHECK (char_length(btrim(run_instructions)) BETWEEN 2 AND 5000),
  -- Server snapshot of [{criterionIndex, given, when, then, passed, note}] for the Brief version.
  acceptance_results JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(acceptance_results) = 'array'),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'accepted', 'changes_requested')),
  reviewed_by UUID REFERENCES app_users(id) ON DELETE RESTRICT,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  CHECK (demo_url IS NOT NULL OR release_url IS NOT NULL),
  CHECK (
    (status = 'submitted' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status <> 'submitted' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CHECK (
    (status = 'submitted' AND review_note IS NULL)
    OR (status = 'accepted' AND (review_note IS NULL OR char_length(review_note) <= 3000))
    OR (status = 'changes_requested' AND char_length(btrim(review_note)) BETWEEN 10 AND 3000)
  )
);
CREATE INDEX idx_deliveries_project ON deliveries (build_project_id, created_at DESC);

CREATE TABLE adoption_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES deliveries(id) ON DELETE RESTRICT,
  wish_id UUID NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  -- Server-derived: wish_owner (tester_authorization_id NULL) or authorized_tester.
  tester_basis TEXT NOT NULL CHECK (tester_basis IN ('wish_owner', 'authorized_tester')),
  tester_authorization_id UUID REFERENCES wish_tester_authorizations(id) ON DELETE RESTRICT,
  tried_product BOOLEAN NOT NULL,
  solved_core_problem BOOLEAN NOT NULL,
  continued_use_intent TEXT NOT NULL CHECK (continued_use_intent IN ('yes', 'maybe', 'no', 'not_applicable')),
  feedback TEXT NOT NULL CHECK (char_length(btrim(feedback)) BETWEEN 10 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  withdrawal_reason TEXT CHECK (withdrawal_reason IS NULL OR char_length(btrim(withdrawal_reason)) BETWEEN 1 AND 500),
  CHECK (
    (tester_basis = 'wish_owner' AND tester_authorization_id IS NULL)
    OR (tester_basis = 'authorized_tester' AND tester_authorization_id IS NOT NULL)
  ),
  CHECK (NOT (solved_core_problem AND NOT tried_product))
);
-- At most one active (non-withdrawn) feedback per delivery and submitter.
CREATE UNIQUE INDEX adoption_feedback_active_key
  ON adoption_feedback (delivery_id, submitted_by) WHERE withdrawn_at IS NULL;
CREATE INDEX idx_adoption_feedback_wish ON adoption_feedback (wish_id, created_at DESC);
CREATE INDEX idx_adoption_feedback_delivery ON adoption_feedback (delivery_id);

-- Event types: delivery_submitted, delivery_accepted, delivery_changes_requested,
-- feedback_submitted, wish_adopted, tester_authorized.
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

-- 2027-01-01 M6 (ADR-0008): durable outbox for business notification emails.
-- Enqueued in the same transaction as the in-app notification; sent by the
-- token-protected worker route with exponential backoff (max 5 attempts).
CREATE TABLE email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  recipient_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL CHECK (char_length(recipient_email) >= 3),
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  body_text TEXT NOT NULL CHECK (char_length(body_text) BETWEEN 1 AND 5000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_error TEXT,
  dedupe_key TEXT NOT NULL UNIQUE CHECK (char_length(dedupe_key) BETWEEN 1 AND 200),
  sent_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (attempts >= 0 AND max_attempts > 0 AND attempts <= max_attempts),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);
CREATE INDEX idx_email_outbox_status_next ON email_outbox (status, next_attempt_at);
CREATE INDEX idx_email_outbox_recipient ON email_outbox (recipient_user_id);

-- Fixed-window per-actor rate limit counters (M6; accessed via raw SQL only).
CREATE TABLE rate_limit_counters (
  bucket_key TEXT NOT NULL CHECK (char_length(bucket_key) BETWEEN 1 AND 200),
  window_start TIMESTAMPTZ(6) NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (bucket_key, window_start)
);
CREATE INDEX idx_rate_limit_counters_window_start ON rate_limit_counters (window_start);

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
-- 6) M4 (ADR-0006): Brief edits append immutable brief_versions rows; confirming pins
--    confirmed_version/confirmed_by/confirmed_at; publishing requires a confirmed public Brief.
-- 7) Public build opportunities require a published + public + confirmed-current Brief on a
--    public, non-archived Wish in status 'build_ready' (also shown while 'building').
-- 8) Pending applications never change Wish status or create a project; accepting one creates
--    the in_progress build_project, its first status-history row and moves Wish to 'building'.
-- 9) Only the Wish manager (personal creator or workspace owner/admin) may edit/confirm/publish
--    the Brief or decide applications; platform moderators have no Brief management rights.
-- 10) M6 (ADR-0008): business notification emails are enqueued in email_outbox in the same
--     transaction as notifications; magic-link and invitation emails are sent synchronously.
--     Email content never contains feedback bodies, other recipients' emails, or tokens.
-- 11) M6: rate_limit_counters is a fixed-window per-actor counter table; application/delivery/
--     feedback creates also accept an optional Idempotency-Key and replay without duplicate
--     side effects. The outbox worker keeps pruning expired counters; C-14 adds a dedicated
--     retention cleanup pass with the same 1-day window.
-- 12) C-14 (ADR-0009): no schema change. Account deletion anonymizes app_users (synthetic email,
--     display_name "已注销用户", deleted_at set) and keeps authored content under that tombstone.
--     Retention cleanup removes notifications >90d, sent/failed email_outbox >30d (never pending),
--     idempotency_keys >30d, audit_logs >730d and rate_limit_counters with window_start >1d old.
