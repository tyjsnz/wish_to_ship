# ADR-0007：M5 交付、试用反馈与采用闭环裁决

- 状态：**已接受**（用户于 2026-12-31 回复“按建议全部通过”，D1–D6 均按建议口径生效）
- 日期：2026-12-31
- 起草：WorkBuddy（应“继续 M5，先出 C-09 和 C-10 的 ADR 草案”）
- 依据：`docs/PRD.md` §4.6/§4.7/§5.3/§6.1/§6.2/§8.4/§9.3、`docs/IMPLEMENTATION_PLAN.md` C-09/C-10/C-12（M5 部分）、`docs/ACCEPTANCE_TESTS.md` AT-016–AT-020/AT-022、`docs/AGENT_TASKS.md` M5、ADR-0001（#6/#8/#9）、ADR-0006
- 解决的问题：**C-09**（原始需求者/授权测试者模型与 `adopted` 规则）、**C-10**（Delivery 必填要求与 Delivery/BuildProject/Wish 状态映射）
- 确认后关闭：C-09、C-10；推进 C-12 的 M5 部分（OpenAPI 冻结）

## 0. 需要你确认的决策点

| 编号 | 问题 | 建议（正文按此写） | 备选 |
|---|---|---|---|
| D1 | 测试者授权挂在哪一层、怎么授 | **Wish 级授权**：`wishes.owner_user_id` 隐式具备测试者资格；其他已注册用户由 Wish 经理显式授权并留痕（`wish_tester_authorizations`），输入为 `userId`，候选来自本需求 `trial_opt_in` 证据参与者；不用邮箱邀请 | Delivery 级授权；或经理按邮箱邀请（会暴露邮箱是否已注册） |
| D2 | `adopted` 是否要求交付先被经理 `accept` | **不强制**（贴合 AT-018/AT-020 字面）：有效正向反馈所在的交付必须是所属项目的最新交付且状态为 `submitted` 或 `accepted`；交付 `accepted` 本身永不触发 `adopted`，也不阻挡 `adopted` | 强制要求交付为 `accepted` |
| D3 | 撤回/授权变化后如何“重新评估 adopted” | **撤回反馈会触发重评估**：若 `adopted` 的最后一条有效正向反馈被其提交者撤回，系统自动 `adopted → shipped`（写历史+审计，Shipped 案例立即下架）；**撤回授权不追溯**已提交反馈（提交时固化 `tester_basis` 与授权引用） | 保持 `adopted` 仅标记失效；或授权撤回也追溯 |
| D4 | 多项目下 Wish 与项目状态如何对应 | **聚合规则**：任一项目 `in_progress` → Wish `building`；无 `in_progress` 且有已交付（`submitted`/`accepted`）项目 → Wish `shipped`；提交交付即可能进入 `shipped`（PRD §6.1 “shipped = 有交付物”）；审核 `accept` 不改 Wish；`request_changes` 使项目回 `in_progress`、Wish 回 `building`；`building`/`shipped` 不作为 `/transition` 手动目标 | 任一交付提交即无条件 `shipped`；或交付审核通过才 `shipped` |
| D5 | Delivery 必填与审核动作 | **必填**：`demoUrl`/`releaseUrl` 至少一个（仅 http/https）、`summary`、`knownLimitations`、`runInstructions`、逐项验收结果（覆盖当前已确认 Brief 版本全部验收标准；未通过项必须写说明）；**审核仅** `accept` / `request_changes`（后者必填说明，不提供 `reject` 独立终态） | 保留 `reject` 独立终态；允许无地址只交说明 |
| D6 | 公开 Shipped 案例字段与反馈口径 | 只展示：公开 Wish/Brief 字段、当前有效交付的 http/https 链接+说明+已知限制、聚合计数（有效正向反馈数、有效试用反馈数）、建造者显示名；不展示测试者身份/邮箱、反馈正文、内部 ID | 不显示建造者名或聚合计数 |

> 以上 6 项已按“建议”列全部确认（2026-12-31），正文即最终口径。

## 1. 背景与现状

M4（ADR-0006）已交付 Brief、公开机会、承接申请与 `in_progress` 项目，`/builds` 可查看项目；但项目无法提交进度或交付，Wish 停在 `building`，`shipped`/`adopted` 在转换图中仍是 409 并提示 M5。

- **C-09 现状**：参考 schema 只有 `adoption_feedback.is_authorized_tester` 布尔值，没有任何授权动作或授权实体，等于允许反馈者自报身份；只有“原始需求者”可被隐含推断，工作区需求的经理/成员与 `trial_opt_in` 参与者都没有明确身份定义；`adopted` 所需的反馈组合规则未定义，撤回后如何重评估也未定义。
- **C-10 现状**：草案 `DeliveryCreate` 只必填 `summary`，所有 URL 与验收清单可省略，无法防止“只写一句已完成”；验收结果与 Brief 验收标准无关联；Delivery、BuildProject、Wish 的状态映射没有写清，且同一 Brief 允许多个独立项目（ADR-0006）后映射必须对多项目成立。
- 约束：`adopted` 必须由真实试用支撑（PRD §6.1、ADR-0001 #6/#9）；交付不等于采用、审核接受不等于采用；不删除历史；权限与公开字段必须服务端强制。

## 2. C-09：授权测试者与 `adopted` 规则

### 2.1 角色定义

1. **原始需求者**：`wishes.owner_user_id`（M2 记录的创建者）。默认具备该 Wish 的测试者资格，无需授权记录。
2. **授权测试者**：由 Wish 经理（`canManageWish`：个人创建者；工作区 Owner/Admin 或仍为成员的创建者）显式授权并留下授权记录的已注册用户。授权只对单个 Wish 有效，不跨 Wish、不跨工作区自动生效。
3. **谁不能反馈**：未授权用户（包括普通工作区成员、平台 Moderator、项目的 Builder、其他公开浏览者）不能提交试用反馈；请求体若带 `isAuthorizedTester` 等服务端字段一律 400（strict）。Builder 不能给自己的交付写试用反馈。
4. **授权时机**：Wish 状态 ∈ `build_ready | building | shipped | adopted` 且未归档时可授权/撤回；更早状态返回 409 `WISH_STATE_CONFLICT`。

### 2.2 数据模型（迁移草案，待确认后落地）

新增 `wish_tester_authorizations`（授权历史只增不删，撤回为软标记）：

- `id`、`wish_id`（FK `wishes` CASCADE）、`tester_user_id`（FK `app_users` RESTRICT）、`granted_by`（FK RESTRICT）、`granted_at`、`note`（可空，trim ≤300）、`revoked_at`、`revoked_by`（FK RESTRICT）、`revoke_reason`（可空，trim ≤500）。
- CHECK：`revoked_at` 与 `revoked_by` 同空同非空。
- 部分唯一索引 `(wish_id, tester_user_id) WHERE revoked_at IS NULL`：同一 Wish 同一用户同时只有一条有效授权；撤回后可再次授权，历史保留。

新增 `adoption_feedback`（不采用参考 schema 的 `is_authorized_tester` 自报布尔值）：

- `id`、`delivery_id`（FK `deliveries` RESTRICT）、`wish_id`（FK `wishes` CASCADE，冗余用于查询与索引）、`submitted_by`（FK RESTRICT）、`tester_basis ∈ wish_owner | authorized_tester`、`tester_authorization_id`（FK `wish_tester_authorizations` RESTRICT，可空）。
- CHECK：`wish_owner` ⇔ `tester_authorization_id IS NULL`；`authorized_tester` ⇔ 非空；应用层保证授权记录属于同一 Wish 且提交时有效。
- `tried_product BOOLEAN NOT NULL`、`solved_core_problem BOOLEAN NOT NULL`、`continued_use_intent ∈ yes | maybe | no | not_applicable`、`feedback TEXT NOT NULL`（trim 10–5000，记录问题与改进点）、`created_at`、`withdrawn_at`、`withdrawal_reason`（可空 ≤500）。
- CHECK：`NOT (solved_core_problem AND NOT tried_product)`；校验层同样拒绝 `triedProduct=false` 且 `solvedCoreProblem=true`（400 `VALIDATION_ERROR`）。
- 部分唯一索引 `(delivery_id, submitted_by) WHERE withdrawn_at IS NULL`：同一测试者对同一交付同时只有一条有效反馈；要改口径只能先撤回再重新提交，不提供原地修改。反馈内容不可编辑、不可物理删除。

### 2.3 授权接口与权限

- `GET /api/v1/wishes/{wishId}/testers`（仅经理）：返回 `{ owner: { userId, displayName }, testers: WishTesterDto[], candidates: TesterCandidateDto[] }`。
  - `WishTesterDto`：`id, userId, displayName, status(active|revoked), note, grantedAt, revokedAt`（不含邮箱）。
  - `candidates`：该 Wish 上 `trial_opt_in` 证据的 `actor_user_id` 去重、排除 owner 与当前有效授权者，返回 `{ userId, displayName }`，供经理直接点选授权。
- `POST /api/v1/wishes/{wishId}/testers`（仅经理），strict body `{ userId, note? }`：
  - 用户不存在 → 404 `TESTER_USER_NOT_FOUND`；`userId` 为 owner → 400 `VALIDATION_ERROR`（所有者默认具备资格）；已有有效授权 → 409 `TESTER_ALREADY_AUTHORIZED`；Wish 归档或不在可授权状态 → 409 `WISH_STATE_CONFLICT`。
  - 成功 201 `{ tester }`，写 `wish.tester_authorized` 审计（`entityType: wish_tester_authorization`）。
- `POST /api/v1/wishes/{wishId}/testers/{testerId}/revoke`（仅经理），strict body `{ reason? }`：置 `revoked_at/revoked_by/revoke_reason`；已撤回时幂等返回 200；写 `wish.tester_revoked` 审计。撤回只阻止新的反馈，不追溯已有反馈（D3）。

### 2.4 试用反馈的提交、撤回与读取

- `POST /api/v1/deliveries/{deliveryId}/feedback`（登录；仅该 Wish 的 owner 或提交时有效授权的测试者）：
  - strict body：`{ triedProduct: boolean, solvedCoreProblem: boolean, continuedUseIntent, feedback }`；拒绝 `isAuthorizedTester`、`wishId`、`status`、`submittedBy` 等字段（400）。
  - 交付不存在或不可见 → 404 `DELIVERY_NOT_FOUND`；非授权者 → 403 `BUILD_ACTION_FORBIDDEN`；交付不是所属项目当前最新交付，或状态为 `changes_requested`，或 Wish 已归档 → 409 `DELIVERY_STATE_CONFLICT`；已有有效反馈 → 409 `FEEDBACK_DUPLICATE`。
  - 服务端计算 `wish_id`、`tester_basis`、`tester_authorization_id` 并固化；返回 201 `{ feedback }`；写 `adoption_feedback.submitted` 审计；给 Wish 经理写站内通知。
- `POST /api/v1/adoption-feedback/{feedbackId}/withdraw`（仅反馈提交者），strict body `{ reason? }`：置 `withdrawn_at/withdrawal_reason`；已撤回幂等 200；经理或其他角色可见但无权撤回 → 403；不可见 → 404 `FEEDBACK_NOT_FOUND`。写 `adoption_feedback.withdrawn` 审计，并在同一事务内按 §2.6 重新评估 `adopted`。
- `GET /api/v1/deliveries/{deliveryId}/feedback`：Wish 经理返回该交付全部反馈（含已撤回）；提交者本人仅返回自己的反馈；Builder 与其他用户不可读（403/404）。
- `AdoptionFeedbackDto`（12 字段）：`id, deliveryId, wishId, submittedByDisplayName, testerBasis, triedProduct, solvedCoreProblem, continuedUseIntent, feedback, createdAt, withdrawnAt, withdrawalReason`。不含邮箱、内部用户 ID、授权人 ID。

### 2.5 `AdoptionPolicy m5-v1` 与 `adopted` 转换

1. `adopted` 只能由需求经理（`canManageWish`）通过 `POST /api/v1/wishes/{wishId}/transition` 发起；平台 Moderator、Builder、测试者、普通成员一律 403 `WISH_ACTION_FORBIDDEN`。图要求当前 Wish 为 `shipped`，否则 409 `WISH_STATE_CONFLICT`。
2. 策略 `m5-v1` 唯一必需条件 `authorized_positive_feedback`：存在至少一条**有效正向反馈**，定义（全部满足）：
   - `withdrawn_at IS NULL`；`tried_product = true` 且 `solved_core_problem = true`；
   - 由该 Wish 的 owner 或提交时有效的授权测试者提交（`tester_basis` + 授权引用固化）；授权后来被撤回不回溯（D3）；
   - 所属交付是该交付所在项目的最新交付（按 `created_at DESC, id DESC`），且交付状态 ∈ `submitted | accepted`（`changes_requested` 不计）；
   - 交付所属项目的 Brief 属于当前 Wish（`delivery → build_project → brief.wish_id = wish.id`）。
3. 不满足时返回 409 `ADOPTION_NOT_READY`，`details = { policyVersion: "m5-v1", missingRequirements: ["authorized_positive_feedback"] }`，不改变状态、不写历史。没有反馈、只有未试用/未解决反馈、反馈已撤回、交付被要求修改后未重新交付，都被拒绝（AT-018）。
4. 成功时同一事务：Wish `shipped → adopted`；`wish_status_history` 新增行并写入 `metadata`（见下）`{ policyVersion: "m5-v1", adoptedByFeedbackIds: [...当前全部有效正向反馈 id，按 created_at 升序], positiveTesterCount }`；写 `wish.transitioned` 审计（含相同引用与 `trigger: "adoption_verified"`）；不自动归档项目、不删除任何 Delivery/Feedback。
5. 为记录反馈引用，`wish_status_history` 新增列 `metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object')`（既有行默认空对象，不影响 M3/M4 查询）。

### 2.6 撤回后的重评估

- 提交者撤回反馈（`withdraw`）后，在同一事务内重算 `m5-v1`：
  - Wish 不是 `adopted`：不做状态变化（之后尝试 `adopted` 时会按新事实被拒绝）。
  - Wish 是 `adopted` 且仍有其他有效正向反馈：保持 `adopted`。
  - Wish 是 `adopted` 且不再有任何有效正向反馈：系统自动 `adopted → shipped`（不经过用户 `/transition`），写 `wish_status_history`（`from adopted, to shipped`，`actor_user_id` 为空，`metadata: { trigger: "feedback_withdrawn", withdrawnFeedbackId, policyVersion: "m5-v1" }`）与 `wish.transitioned` 审计（`trigger: "feedback_withdrawn"`）；公开 Shipped 页面立即不再列出该 Wish。已撤回的反馈与历史保留。
- 若 `adopted` Wish 之后仍无有效正向反馈，再次 `shipped → adopted` 会被 409 拒绝，直到获得新的有效正向反馈。
- 说明：PRD §6.1 表把 `adopted` 的出口写为仅 `archived`；本条规定只发生在“支持证据被其提交者撤回”时，是证据诚实性要求，需在确认时一并接受（D3）；若不接受则采用备选：保持 `adopted`，仅写审计 `wish.adoption_support_invalidated` 并在 Shipped 页面加“支持反馈已撤回”标记，不再自动改状态。

## 3. C-10：Delivery 要求与状态映射

### 3.1 交付提交（AT-017）

- 接口：`POST /api/v1/build-projects/{projectId}/deliveries`，**仅该项目的 Builder**（`build_projects.builder_user_id`），且项目当前状态必须为 `in_progress`、Wish 未归档；否则 403 `BUILD_ACTION_FORBIDDEN` / 404 `PROJECT_NOT_FOUND` / 409 `DELIVERY_STATE_CONFLICT`。经理、Moderator、其他用户不能代交。
- strict body（未知字段 400）：
  - `demoUrl?`、`releaseUrl?`：仅 `http://` 或 `https://`，≤500 字符；**两者至少一个**（PRD §4.7、C-10）。
  - `sourceUrl?`、`documentationUrl?`：同上，仅 http/https，≤500。
  - `summary`：完成说明，trim 20–5000。
  - `knownLimitations`：已知限制，trim 2–3000，必填（无则显式写“无”）。
  - `runInstructions`：部署/运行说明，trim 2–5000，必填（托管 demo 须说明如何访问与试用）。
  - `acceptanceResults`：数组，必须**逐项覆盖当前已确认 Brief 版本的 `acceptanceCriteria`**：`criterionIndex` 恰好是 `0..n-1` 各一次，每项 `{ criterionIndex, passed: boolean, note? }`（`note` ≤1000；`passed=false` 时 `note` 必填，trim 2–1000）。缺项、重复、越界、不通过却不写说明均 400 `VALIDATION_ERROR`（`details.issues`）。
- URL 校验（服务端统一 `new URL`）：协议仅 http/https；必须有 hostname；拒绝带用户名/密码的 URL；拒绝 `javascript:`、`data:`、`file:` 等；不自动抓取、不内嵌 iframe/图片，展示链接统一 `rel="noopener noreferrer nofollow"`、`target="_blank"`。
- 写入（同一事务，锁项目与 Wish 行）：
  - 插入 `deliveries` 行：`status='submitted'`、`brief_version = 当前 Brief current_version`、`acceptance_results` 为服务端快照（`[{ criterionIndex, given, when, then, passed, note }]`，来自当前 Brief 版本），`submitted_by = actor.id`。
  - 项目：`in_progress → submitted`，写 `build_project_status_history`。
  - Wish：按 §3.3 聚合规则，若已无其他 `in_progress` 项目则 `building → shipped`，写 Wish 历史（`metadata: { trigger: "delivery_submitted", projectId, deliveryId }`）与 `wish.transitioned` 审计（`trigger: "delivery_submitted"`）；若还有其他 `in_progress` 项目，Wish 保持 `building`。
  - 写 `delivery.submitted` 审计；给原始需求者与 Wish 经理写站内通知（去重同一人）。
  - 201 `{ delivery, project }`。
- `DeliveryDto`（15 字段）：`id, projectId, briefVersion, demoUrl, releaseUrl, sourceUrl, documentationUrl, summary, knownLimitations, runInstructions, acceptanceResults, status, reviewNote, reviewedAt, createdAt`。`status ∈ submitted | accepted | changes_requested`。
- 表格约束草案：`deliveries(id, build_project_id FK CASCADE, submitted_by FK RESTRICT, brief_version, demo_url, release_url, source_url, documentation_url, summary, known_limitations NOT NULL, run_instructions NOT NULL, acceptance_results JSONB NOT NULL DEFAULT '[]', status CHECK, reviewed_by FK RESTRICT NULL, review_note NULL, created_at, reviewed_at NULL)`；CHECK：`demo_url IS NOT NULL OR release_url IS NOT NULL`；`status='submitted'` 时审核字段为空，否则非空；`changes_requested` 时 `review_note` trim 长度 10–3000。索引 `(build_project_id, created_at DESC)`。每次提交新建一行；旧交付保留作为历史，仅“当前最新交付”可被审核或接受反馈。

### 3.2 交付审核

- 接口：`POST /api/v1/deliveries/{deliveryId}/review`，**仅 Wish 经理**（平台 Moderator、Builder、其他人 403/404）。strict body `{ decision: "accept" | "request_changes", reviewNote? }`：`request_changes` 必须填 `reviewNote`（trim 10–3000）；`accept` 可选（≤3000）。
- 前置：交付为所属项目当前最新交付且 `status='submitted'`、项目 `status='submitted'`、Wish 未归档；否则 409 `DELIVERY_STATE_CONFLICT`。
- 同一事务（锁交付/项目/Wish 行）：
  - `accept`：交付 → `accepted`（写 `reviewed_by/reviewed_at/review_note`）；项目 `submitted → accepted` + 项目历史；Wish 状态不变（仍 `shipped`；**永不触发 `adopted`**）；写 `delivery.reviewed` 审计；通知 Builder。接受后该项目不能再提交新交付。
  - `request_changes`：交付 → `changes_requested`；项目 `submitted → in_progress` + 项目历史；若 Wish 为 `shipped` 则 `shipped → building`（Wish 历史 `metadata: { trigger: "delivery_changes_requested", deliveryId, projectId }` + 审计 `wish.transitioned`）；写 `delivery.reviewed` 审计；通知 Builder。Builder 修改后重新提交一条新的 Delivery（回到 §3.1）。
- M5 不提供 `reject` 独立终态与项目 `cancelled/withdrawn/stalled/reopened` 等分支（D5）；草案 OpenAPI 的 `reject` 决策与参考 schema 的对应值在冻结时移除。

### 3.3 BuildProject 与 Wish 状态映射（聚合规则，D4）

M5 实际使用的项目状态转换（其余状态仍保留在枚举/CHECK 中但不产生）：

| 触发 | 项目 | Wish（聚合） |
|---|---|---|
| Builder 提交交付 | `in_progress → submitted` | 无其他 `in_progress` 项目：`building → shipped`；否则不变 |
| 经理 `accept` 交付 | `submitted → accepted` | 不变（`shipped` 保持；若因其他项目仍 `building` 则保持） |
| 经理 `request_changes` | `submitted → in_progress` | 若为 `shipped`：`shipped → building` |
| 经理 `POST /transition` → `adopted` | 不变 | `shipped → adopted`（仅满足 `m5-v1`） |
| 提交者撤回最后一条有效正向反馈 | 不变 | `adopted → shipped`（系统，D3） |
| 归档 | 不变 | `building / shipped / adopted → archived`（经理；公开治理权限同 M3） |
| 恢复 | 不变 | 仅 `archived → triage`（权限同 M3，不回到 adopted） |

聚合计算函数（服务端唯一实现，所有项目状态变化后调用）：若 Wish 当前为 `building` 或 `shipped`：

1. 该 Wish 下任一项目为 `in_progress` → 目标 `building`；
2. 否则若任一项目为 `submitted` 或 `accepted` → 目标 `shipped`；
3. 目标与当前不同时写 Wish 历史与 `wish.transitioned` 审计；`adopted` 不参与聚合（仅由 §2.5/§2.6 改变）。

于是多项目场景（ADR-0006 允许同一 Brief 多个独立项目）保持语义一致：只要还有一个项目在 `in_progress`，Wish 就是 `building`；全部不再进行中且至少一份交付已提交，才进入 `shipped`。

### 3.4 M5 Wish 转换图（`/transition`）

在原 `M4_TRANSITION_GRAPH`（ADR-0006 §2）基础上：

| 从 | 新增允许到 | 方式 |
|---|---|---|
| `building` | `shipped` | **仅系统**（交付提交/聚合）；`/transition` 手动发 `shipped` 返回 409 `WISH_STATE_CONFLICT` 并提示“由提交交付自动进入” |
| `shipped` | `adopted` | 经理 `/transition`，满足 `m5-v1`；Moderator 403 |
| `shipped` | `building` | **仅系统**（`request_changes` 聚合）；手动 409 |
| `shipped` | `archived` | 经理 / 公开治理 Moderator（原因必填，同 M3） |
| `adopted` | `archived` | 经理 / 公开治理 Moderator（原因必填） |
| `adopted` | `shipped` | **仅系统**（撤回最后一条有效正向反馈，D3） |

`/transition` 仍拒绝任何跳级或手改 `status`；`shipped`/`adopted` 不再返回“属 M5”的 409 提示；`adopted` 未满足条件返回 §2.5 的 `ADOPTION_NOT_READY`；公开机会/申请条件不变（Wish 为 `shipped` 后申请接口返回 409 `OPPORTUNITY_NOT_OPEN`，公开机会早已不列出）。

### 3.5 进度更新（AT-016，最小范围）

- `build_updates`（表名沿用参考 schema，字段精简）：`id, build_project_id FK CASCADE, author_user_id FK RESTRICT, status_label (可空, trim ≤80), body (trim 5–5000), created_at`；不设 `visibility`（M5 不做公开发布），Builder 与 Wish 经理可读，其他用户 403/404。
- `POST /api/v1/build-projects/{projectId}/updates`（仅 Builder，项目 `in_progress` 或 `submitted`，Wish 未归档；strict body `{ statusLabel?, body }`）→ 201 `{ update }`；`GET` 同项目页返回 `{ items }` 按时间倒序。`BuildUpdateDto`：`id, projectId, authorDisplayName, statusLabel, body, createdAt`。不写审计（非权限/状态变更），不产生通知。

## 4. 公开 Shipped 案例（仅授权字段，D6）

- 页面 `/shipped`（把现有占位页替换为真实列表）与 `/shipped/[slug]` 详情；对应匿名接口 `GET /api/v1/public/shipped`、`GET /api/v1/public/shipped/{slug}`。仅列出/可见：Wish `status='adopted'`、`visibility='public'`、`archived_at IS NULL`、`public_consent_at IS NOT NULL`；其他（含被自动回退为 `shipped`、被归档或转私有）一律不出现在列表，详情 404。
- `ShippedCaseSummary`（8 字段）：`wishPublicRef, wishSlug, title, summary, categoryKey, categoryLabel, tags, adoptedAt`。
- `ShippedCaseDetail`（12 个顶层字段）：上述 8 字段 + `builderDisplayName`、`delivery`、`positiveTesterCount`、`trialTesterCount`；其中 `delivery` 为 7 字段对象 `{ demoUrl, releaseUrl, sourceUrl, documentationUrl, summary, knownLimitations, reviewedAt }`（以冻结 OpenAPI 为准，原则如下）。
  - `delivery` 取该 Wish 下最近一次有效交付（优先 `accepted`，否则最新 `submitted`），只含 http/https 链接、说明、已知限制与审核时间；链接安全展示规则同 §3.1。
  - 计数只统计 `withdrawn_at IS NULL` 的有效反馈；不返回测试者身份、显示名、邮箱、反馈正文或任何内部 ID。
- 列表按 `adoptedAt`（取最近一次 `shipped → adopted` 的历史时间）倒序分页。

## 5. 通知（M5 最小范围，非本轮裁决焦点）

- 新增参考 schema 的 `notifications` 表（站内通知：`recipient_user_id, event_type, title, body, target_type, target_id, read_at, created_at`）；M5 在同一事务内写入的最小事件：交付提交（通知 Wish owner 与经理）、交付审核结果（通知 Builder）、收到试用反馈（通知 Wish 经理）、Wish 进入 `adopted`（通知 Builder 与给出正向反馈的测试者）。`GET /api/v1/notifications` 与标记已读接口，头部显示未读数。
- 邮件基础版为可选项，走既有 `EmailProvider` 端口并保持本地文件模式；真实 Resend 投递仍不列为 M5 验收项。

## 6. 本轮不做（边界）

- 不实现支付/托管/悬赏、30 天回访（LOOP-004，P1）、分析集成（LOOP-005，P2）、开发者信誉分（P2）、AI、自动超时提醒/项目自动重开（`stalled/reopened/cancelled/withdrawn`）、交付 `reject` 终态、试用反馈编辑与讨论串、测试者邮件邀请、公开反馈正文、Brief 变更。
- 不改动 M0–M4 已冻结契约与权限矩阵；不改 `LICENSE`；不 `git push`。

## 7. 验收与测试口径（AT-016–AT-020，AT-022 回归）

- **AT-016**：`in_progress` 项目的 Builder 提交进度成功并记录作者/时间/内容；非 Builder（含经理、其他用户）403；项目 `accepted` 后不可再提交（409）。
- **AT-017**：交付缺 `demoUrl` 与 `releaseUrl`、URL 非 http/https（如 `javascript:`）、缺 `knownLimitations`/`runInstructions`、验收清单缺项/重复/越界、失败项无说明 → 400；合法提交 201 且 `status='submitted'`、项目 `submitted`、无其他进行中项目时 Wish `shipped`；链接展示带 `rel="noopener noreferrer nofollow"`。
- **AT-018**：交付已提交（Wish `shipped`）但无反馈，经理转 `adopted` → 409 `ADOPTION_NOT_READY`（`missingRequirements: ["authorized_positive_feedback"]`）；只有未解决/未试用/已撤回反馈或反馈所在交付为 `changes_requested` 同样拒绝；`accept` 交付本身不改变 Wish 为 `adopted`。
- **AT-019**：授权测试者/原始需求者提交反馈 → 201，记录 `tester_basis`、交付与 Wish 关联、`triedProduct/solvedCoreProblem/continuedUseIntent/feedback`；未授权用户（含 Builder、Moderator）403；请求体带 `isAuthorizedTester` → 400；撤回后重评估按 §2.6。
- **AT-020**：至少一条有效正向反馈存在时经理执行 `adopted` 转换成功，历史 `metadata.adoptedByFeedbackIds` 与审计包含反馈引用；只有负向反馈不可 `adopted`；`adopted` 后撤回唯一有效正向反馈 → 自动回 `shipped` 且 `/shipped` 不再展示；非经理（Moderator/Builder/测试者）尝试 → 403。
- **AT-022 回归**：授权、撤回、交付提交/审核、反馈、`adopted` 与自动回退均写审计与必要历史，保留 actor/action/entity/时间/变更摘要。
- **其他回归**：AT-001–AT-015、M1–M4 单测/集成/E2E 必须继续通过；M4 测试中 `shipped`/`adopted` 的“属 M5”提示断言按本 ADR 更新。

## 8. 确认后的下一步（已确认，按此执行）

1. 用户确认 D1–D6 → 本 ADR 状态已改为“已接受”，C-09/C-10 关闭。
2. 写 `docs/m5-implementation-plan.md`（文件/迁移/测试计划），冻结 `api/openapi.yaml` M5 路径与 schema（`additionalProperties: false`），版本升至 `1.4.0`。
3. 迁移草案 `20261231020000_m5_delivery_feedback`：`wish_tester_authorizations`、`deliveries`、`adoption_feedback`、`build_updates`、`notifications`；`ALTER TABLE wish_status_history ADD COLUMN metadata JSONB NOT NULL DEFAULT '{}'::jsonb`；同步 `db/schema.sql` 与 Prisma 模型。
4. 实现 `modules/build`（updates/delivery/review）、`modules/feedback`（testers/feedback/adoption policy）、`modules/wish`（M5 图与聚合）、`modules/notification`，页面 `/builds/[projectId]`、测试者与反馈面板、`/shipped`、`/shipped/[slug]`、`/notifications`，再写单测/真实 PG 集成/E2E 并更新状态文档与 CHANGES.log。
