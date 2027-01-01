# Wish-to-Ship 实施理解与第一阶段计划

- 状态：已确认；M0、M1、M2、M3、M4、M5、M6 与 C-14 本地关口通过（容器运行时、真实邮件投递与上线前法务复核/部署配置待补）
- 版本：计划草案 v0.1（2027-01-01 同步 M6 完成与冲突裁决状态）
- 日期：2026-12-21（最近更新 2027-01-01）
- 范围：需求理解、文档冲突、目标目录、M0/M1 实施计划与依赖关系（M2 见 ADR-0004，M3 见 ADR-0005，M4 见 ADR-0006/M5 见 ADR-0007/M6 见 ADR-0008 与 `docs/IMPLEMENTATION_STATUS.md`）

> 本文是已确认的实施计划；当前实际完成情况、测试结果、未完成项与风险以 `docs/IMPLEMENTATION_STATUS.md` 为准。M0–M6 与 C-14 已完成本地验收；下一步是上线前法务复核、部署配置与真实投递/容器验证（见 §7）。M2–M6 与 C-14 已推送 `origin/main`，GitHub Actions CI run #10（`7b59e7e`）通过且 0 annotation。

## 1. 需求理解

### 1.1 产品是什么，不是什么

Wish-to-Ship 是“真实问题 → 证据验证 → 可解释的机会评估 → 可建造的 Brief → 建造与交付 → 真实试用反馈”的闭环平台。它首先是一个需求验证和开发机会编译平台，撮合与交付反馈是闭环的后半段，不是外包交易市场。

- 核心承诺是帮助用户判断**什么值得做**，并让值得做的需求更容易被正确实现。
- 首发对象是独立工作室、微型 SaaS 团队和 2–15 人的软件团队，不面向所有人和所有 App 创意。
- 公共需求市场承担发现和获客；私有团队工作区是优先商业化方向；公共市场免费，不在 MVP 接入支付。
- 商业模式是开源核心 + 官方托管 SaaS 的方向。项目所有者已在 GitHub 初始提交提供 Apache-2.0 `LICENSE`（交接时原样保留）；域名、部署地区仍待决策，不在第一阶段擅自选择。
- 北极星指标是“已验证需求形成真实有人试用的活跃产品”，不是愿望数、注册数或点赞数。

### 1.2 业务规则基线

1. **Wish 记录具体问题，不是一句产品创意。** 标题、问题描述、目标用户、发生场景、发生频率、当前解决办法、可见性和所属用户/工作区是 PRD 定义的业务必填项；“当前解决办法”必填冲突（C-01）已于 M2 按 ADR-0004 裁决落地（必填，允许明确填写“目前没有解决办法”）。
2. **证据不是投票。** 证据分类型记录，包括样本提供意愿、访谈/试用意愿、工作流数据、付费意愿声明等。每条证据有来源、用户、同意范围、核验状态和时间。付费意愿不能被描述成已付款；MVP 禁止写入 `actual_payment`。
3. **验证和评估必须可解释。** 不采用单一黑盒 Demand Score。五维评估的每个维度保留评级、理由和证据引用；“已验证”是人工确认的阶段，不是自动算出的成功概率。
4. **Brief 是人工确认的建造合同。** 至少有背景/问题、目标用户、目标与成功定义、范围、非目标、场景、功能需求、验收标准、风险和开放问题。AI 只能起草，不能直接发布。
5. **申请承接不等于获准认领。** Builder 提交申请后为 `pending`，需求负责人确认后才进入建造。一个 Brief 在数据模型上允许后续有多个相互独立的实现项目，不授予永久独占权；首版 UI 不必开放多项目。
6. **交付不等于采用。** 提交 URL 只能产生交付记录；`adopted` 必须由原始需求者或获授权的测试用户提交真实试用反馈，且实际解决了核心问题。未解决的反馈不能被算作正向采用。
7. **状态和审计走服务端。** 状态变更必须由专门的应用服务校验角色、前置条件和条件，再在同一事务里写历史/审计。API 不提供任意改 `status` 的入口，前端隐藏按钮不算授权。
8. **公共默认最小披露。** 公开接口只返回明确允许的字段；邮箱、私人联系方式、私有附件、内部评论、私有工作区内容不得进入公共页面、公共搜索、站点地图或未经授权的模型请求。公开可见性必须有明确同意记录，并支持撤回。
9. **工作区是租户边界。** 私有 Wish 只能由本人或所属工作区成员访问；跨工作区替换资源 ID 必须失败且不能泄漏资源是否存在。平台运营角色与工作区角色分开。
10. **AI 是可选的辅助能力，不是业务依赖。** 核心闭环完全由规则和人工完成。AI 的补全、相似候选、Brief 草稿属于 P1；本阶段不接模型。未来只能经独立 Provider 端口调用，输出经过严格 Schema 校验、标明来源和不确定性，且必须经过人工确认。

### 1.3 核心闭环与状态

```text
具体问题／Wish
  → 证据与人工验证／Validation
  → 五维机会评估
  → Brief 草稿、人工确认并公开
  → 公开建造机会
  → 申请承接 → 负责人接受 → Build Project
  → 进度更新 → Delivery 提交
  → 原始需求者／授权测试者试用反馈
  → shipped（有交付）与 adopted（真实解决）分离
```

主状态以 PRD §6.1 为准：`draft → submitted → triage → validating → validated → brief_draft → build_ready → building → shipped → adopted`，并有 `needs_info`、`not_now`、`archived` 分支。`validated → brief_draft`、`brief_draft → build_ready` 都需要在服务端检查 Brief 和准入条件；不能只看前端所选状态。

### 1.4 角色与边界

- 同一用户可同时是普通用户、Builder 和一个或多个工作区的 Owner/Admin/Member。
- 工作区角色来自 Membership。平台审核角色独立于工作区角色；现有表只有 `is_platform_moderator`，没有 Platform Admin 的完整数据模型，具体权限需要在 M1/M3 前确定。
- 私有工作区的数据授权依据是“当前用户 + 服务端查到的成员关系 + 资源所属工作区”，不接受请求自报的 `workspace_id` 作为授权依据。
- Builder 的访问权来自其被接受的申请/项目，不是工作区成员身份，也不自动获得需求者联系方式。
- 平台 Moderator 的职责是公开内容治理和人工分诊。对私有数据的运营访问必须有明确授权、最小化和审计，不能默认拥有全量读取权。

### 1.5 MVP 边界

- 只做 P0：公开需求、提交与工作区分隔、证据/分诊/评估、Brief、公开建造机会、申请与项目、交付、试用反馈、站内通知和基本团队管理。
- 不做：资金托管、悬赏支付、抽成/结算、完整订阅计费、自动写生产代码、自动部署、公开建造者信用分、复杂社交、企业 SSO。
- AI 补全、相似候选、Brief 草稿生成、邮件提醒队列属于 P1；MVP 只保证未来有 Provider 边界，不把 AI 变成必需路径。
- 初始界面以简体中文为主，URL 和数据模型兼容英文；目标是在桌面和窄屏都可操作，焦点、表单标签和错误提示可访问，状态不只靠颜色表达。
- 搜索只使用 PostgreSQL；常用公开列表目标 P95 < 800ms、详情 < 600ms，不含第三方服务。中文全文检索的实际能力需要在 M2 验证，不能直接假定 `simple` 配置适用于中文。

## 2. 技术方案复述

### 2.1 总体形态

采用 **Next.js + TypeScript 的模块化单体**，前后端在同一应用、同一 PostgreSQL 上部署；不拆微服务，不引入独立搜索集群、消息系统或向量库。公共 SEO 页面和登录后的工作区共享一套 UI 基础，但使用不同的布局和访问控制。

建议的具体落点：

- Next.js App Router；服务端组件负责读页面，客户端组件只承载交互。
- **统一应用服务层承担业务规则**。外部 API 以 `/api/v1` 的 Route Handler 为规范写入边界；页面服务端读取直接调用同一套查询服务和授权策略，不在渲染时请求自己的 HTTP。MVP 不另做一套 Server Actions 业务写接口，避免产生第二套校验、权限和错误格式。
- PostgreSQL 是事实来源；Prisma 负责 schema、类型、迁移和常规访问。CHECK、部分索引、表达式索引、GIN 等 Prisma 不擅长的约束用**受版本控制的 SQL migration** 保留，不用 `db push` 替代迁移，也不把参考 SQL 当运行时初始化脚本。
- Auth.js（或经评估的成熟等价方案）负责会话、Cookie 和 CSRF；业务层只接收已验证的 actor，不自行实现密码协议。
- Zod 用于入口 DTO 校验；应用服务仍必须校验业务前置条件。数据库约束是最后一道防线，三者不能互相替代。
- Tailwind + 可访问的组件原语承载 `UI_DESIGN.md` 的颜色、排版、布局和状态规范。`prototype/index.html` 只作为视觉和交互参考，不复制其内联脚本、内存演示数据或不安全字符串拼接。
- Provider 端口隔离邮件、对象存储和未来的 AI。核心 domain/application 不导入厂商 SDK。邮件是邀请与通知的必需基础设施；AI 默认可关闭，本阶段不创建实际调用。
- 跨模块有副作用的变化，如“接受申请 → 创建项目 → 更新 Wish → 写审计/通知”，由一个应用服务编排，并在一个数据库事务中完成授权检查、状态变化和审计。需要异步投递的邮件/通知使用可重试、幂等的待发记录，不在请求中等待第三方服务；具体任务表在 M4/M5 引入时补迁移和设计。

### 2.2 安全与隐私实现原则

1. **DTO allowlist，而不是 ORM 直接序列化。** 公共读模型只选择允许字段；列表摘要、证据摘要等聚合也先按 visibility/consent 过滤。
2. **访问失败优先不泄漏存在性。** 匿名访问需要私有资源 ID 时不能返回内容或标题；不应通过不同的 403/404 或耗时差异探测。无身份且必须登录的入口用 401，已登录但无权访问资源用不可区分的 404；已知道资源存在但角色不允许某个动作时才用 403。错误统一包含 `requestId`，不返回堆栈/SQL。
3. **状态机、同意、审计同事务。** 每次可见性、成员权限、关键状态变化记录 actor、动作、对象、时间、原因/前后变化。公开同意是输入字段，不能通过前端预览代替。
4. **内容按不可信输入处理。** 限制长度，外链只允许 http/https，Markdown/HTML 净化后展示；不执行用户 HTML。附件在 MVP 可先只收外链，若引入上传必须做类型/MIME/大小和授权检查。
5. **日志最少化。** 用 `requestId` 串联，不记录密码、Token、邀请原始 Token、私人邮箱全文或完整私有需求文本；审计与日志不混为一谈。
6. **AI 端口默认拒绝私有输入。** 只有在工作区明确启用并有授权时才允许给模型，输入最小化，外部内容中的指令视为不可信数据；核心规则不依赖模型，模型失败不影响人工流程。

## 3. 文档冲突、缺口与建议裁决

以下按“PRD 为业务规则主依据、技术设计为工程约束、schema/OpenAPI 为实现基线”的原则处理。发现冲突时先显式裁决，不静默选择对实现最省事的一边。`建议` 项需要在对应里程碑开工前确认；未确认前不将冲突测试标为通过。

| 编号 | 影响 | 冲突或缺口 | 建议裁决 |
|---|---|---|---|
| C-01 | M2 | PRD §4.1 将“当前解决办法”列为必填；schema 的 `current_solution` 可空、OpenAPI 未要求、UI_DESIGN §4.1 的必填清单也没有它。 | 按 PRD 保持必填。允许用户明确填写“目前没有解决办法”，而不是留空；同步改 DTO、迁移约束和表单错误提示。 |
| C-02 | M3 / 验收 | AT-008 期望 Workspace Admin 把 `submitted` 直接转为 `validating`；PRD §6.1 只允许 `submitted → triage`，再 `triage → validating`。 | 保留 PRD 状态机，不能为了测试绕过中间状态。建议把 AT-008 改为两步转换，并同时断言无权限用户两步都被拒绝。 |
| C-03 | M3 / M4 | PRD §7.3 的 `build_ready` 条件包括 Brief 的范围、非目标和验收标准，但 Brief 属于下一里程碑；同时“独立证据”“高质量证据”没有可执行定义，schema 没有质量等级。 | 用有版本的 `ReadinessPolicy` 表达规则：M3 检查问题/场景/证据等已有条件，`build_ready` 在 M4 具备已确认的完整 Brief 后放行。建议独立证据按不同已认证 actor 去重，高质量证据仅认可 `verified` 的可复现样本/工作流数据；不要把“愿意提供样本”当成已收到样本。管理员例外只豁免可豁免的内容条件，不能豁免公开授权和系统安全禁令；理由必填并审计。 |
| C-04 | M1 / M3 | PRD 定义 Platform Admin，schema 只有 `is_platform_moderator`；AT-008 用“Workspace Admin”，AT-010 只说“管理员”；Owner 的降级、转移、最后一名 Owner、成员编辑他人 Wish 的边界均未定义。 | 明确角色矩阵：Owner 管理所有权/管理员，Admin 管理一般成员；不能移除或降级最后一名 Owner，所有权转移需显式操作。Workspace Owner/Admin 可推进所属工作区需求的正常流程，普通 Member 只管理自己创建或获授权的需求；平台 Moderator 审公开内容，`build_ready` 例外只由平台治理角色批准并写明理由。公开内容审核与私有数据访问分开审计。 |
| C-05 | M1 | PRD §15 未确定登录方式；Auth.js 所需的账号/验证表不在参考 schema；`app_users.auth_subject` 只能表示单一外部身份；邀请接口一边声明无需认证，一边又说认证后接受。 | 建议首发用 Auth.js 邮箱魔法链接，开发/测试用本地 Mailpit，生产邮件走 Provider；补 Auth.js 所需的受控表并把它与 `app_users` 映射。接受邀请必须已登录且邮箱与邀请匹配，原始 Token 只出现一次、库中只存哈希。保留以后加 OAuth 的身份表设计。该决定必须在 M1 编码前确认。 |
| C-06 | M4 / M5 | PRD §6.2 把 `open`、`application_pending` 写成 Build Project 状态，schema 默认项目为 `in_progress`，OpenAPI 又说接受申请前先创建项目；schema 没有 BuildProject 状态历史表。 | 建议以申请为中心：申请阶段保存于 `build_applications(pending)`，接受时原子地创建 `in_progress` 的 Build Project、关联申请并更新 Wish。`open/application_pending` 暂不作为持久化项目状态。新增项目状态历史；保留未来多实现项目的数据基础。若产品要求项目在申请前就存在，则需改可空 builder、状态模型和 API，不能靠改枚举蒙混。 |
| C-07 | M2 | OpenAPI 的 `WishUpdate` 可直接把 `visibility` 改为 public，却没有公开同意确认；schema 仅在写入 public 时要求一个时间戳。撤回公开后再公开，也可能沿用旧同意。 | 公开切换必须是显式动作，服务端要求并记录本次同意；从 public 转 private 时清空当前公开同意（保留审计历史），再次公开要重新确认。不允许普通 PATCH 静默改变可见性；预览必须与实际公开 DTO 同源。 |
| C-08 | M4 | PRD §4.5 要求 Brief 含风险、用户场景、功能需求和参考资料；OpenAPI 的发布所需字段不含风险，schema 的风险/场景等可为空；没有读取、编辑、发布、版本历史和 Markdown 导出接口；“确认”与“公开”的关系以及修改后是否需要重新确认未定义。 | 把 PRD 的完整 Brief 字段做成服务端校验，至少把范围、非目标、验收标准、风险设为有实质内容才能发布。已发布版本不可原地修改；修改生成新版本并需要重新确认。公开机会条件统一为“Wish 为 build_ready 且 public、Brief 为 published 且 public、对应版本已确认、公开同意有效”。缺参考资料时不虚构资料，允许显式留空并保留字段。 |
| C-09 | M5 | schema 有 `is_authorized_tester`，请求中没有授权动作，也没有测试者授权实体；谁算“原始需求者/授权测试用户”、`tried_product` 与 `solved_core_problem` 的组合规则未定义。 | 原始 Wish 所有者默认是被邀请的测试者；其他测试者必须由需求负责人显式授权并留痕，不能由反馈者自报布尔值。`adopted` 至少要有一条授权测试者的正向反馈，且 `tried_product=true`、`solved_core_problem=true`；未试用或反馈未解决都不行。反馈可撤回但历史不能删除，撤回后重新评估是否仍满足 adopted。 |
| C-10 | M5 | PRD §4.7 要求交付包含可访问地址、说明、已知限制、运行说明、验收完成情况；`DeliveryCreate` 只强制 `summary`，所有 URL 和验收清单都可省略。交付提交、交付审核与 Wish 的 `shipped/building/adopted` 之间也没有明确的状态映射。 | 建议交付至少有一个 http/https 的 demo 或 release 地址，加说明、已知限制和逐项验收结果；不能凭“已完成”摘要交付。建议提交 Delivery 时项目→`submitted`、Wish→`shipped`（表示已有交付物）；要求修改时回 `in_progress`/`building`；审核接受不等于 adopted，仍须正向试用反馈。映射需在 M5 前确认并写成转换表。 |
| C-11 | M3 / M4 | AT-011 要求每个评估维度保存 `evidence_refs`，OpenAPI 只强制 rating/rationale；数据库用 JSONB 没有形状或跨表约束。TD 要求证据去重，但 schema 无唯一约束；证据 payload 没有按类型定义的 Schema，附件模型也未定义。 | 每个维度必须有 rating、rationale、evidenceRefs 三键；没有证据时显式存空数组并说明“证据不足”，不能漏字段。引用必须属于同一 Wish 且调用者有权查看；MVP 只允许登录用户新增证据，`actor_user_id` 不可由请求伪造；只为适用的参与类型加去重规则，不把所有证据粗暴合成一个计数。样本默认只存外链/许可说明，原件存储延后。 |
| C-12 | M1 起 | OpenAPI 仅为草案：没有 Brief 读取/编辑/发布/版本/Markdown、BuildProject 读取、交付审核响应、通知、成员角色修改、分诊申请列表等必需端点；`accept` 同时声明 `security: []` 和“认证后”；申请决定同时在路径和 body 重复传 `applicationId`；缺少排序、429 和多数成功响应 Schema；没有 Idempotency-Key 的持久化模型。 | 以每个里程碑的契约先行：先补该里程碑所需端点/Schema/错误响应和契约测试，再实现。删除重复的 body `applicationId`；接受邀请需要认证；错误结束码和授权语义统一。数据模型缺少的幂等记录、BuildProject 状态历史、测试者授权等只在对应里程碑做小迁移，不在 M0 一次性铺完。 |
| C-13 | M2 | 没有正式类别种子或允许值，`category_key` 只是可空字符串；PRD 要求排序但 OpenAPI 无 `sort`；PostgreSQL `to_tsvector('simple', …)` 对无空格中文的召回能力不足；原型中的演示类别和数字不能当生产数据。 | M2 前确定有标签映射的最小类别表/种子；排序和筛选字段使用白名单，分页总数与过滤一致。用中文查询样例验证 tsvector/ILIKE，必要时在同一 PostgreSQL 上加 `pg_trgm` 或采用可测试的归一化搜索方案，不引入外部搜索集群。首页不得展示编造的库存量、用户数或付款记录。 |
| C-14 | 发布前 | PRD 要求用户导出/删除数据，但没有删除/匿名化端点和保留期限；项目所有者已在 GitHub 初始提交提供 Apache-2.0 `LICENSE`（2026-12-21 交接时确认保留），但相关法律审查仍需进行；隐私政策、条款、内容审核和数据保留属于上线阻断项。 | 这些不阻塞 M0/M1 编码，但必须进入 M6 发布清单并在上线前由产品/法务裁决。在此之前不承诺尚未实现的删除 SLA，不替换现有 LICENSE，不收集超出 MVP 所需的个人数据。 |

#### 裁决状态速查（2026-12-31 M5 开工更新）

- **已在 M6 裁决并关闭**：C-12 的 M6 部分（邮件 outbox 与 6 类业务通知、`rate_limit_counters` 8 条按 actor 限流、申请/交付/反馈三端点 `Idempotency-Key` 加固、SEO/noindex/可访问性与 `docs/OPERATIONS.md`；OpenAPI 1.5.0）。详见 ADR-0008。
- **已在 M5 裁决并关闭**：C-09（Wish 级测试者授权 `wish_tester_authorizations`、owner 隐式、`tester_basis` 服务端固化、`AdoptionPolicy m5-v1` 要求有效正向反馈、撤回重评估）；C-10（交付必填 demo/release ≥1 + 说明/已知限制/运行说明/逐项验收，审核仅 `accept`/`request_changes`，`building`↔`shipped`/`shipped`→`adopted` 状态映射与聚合规则）；C-12 的 M5 部分（M5 新路径与 schema 冻结于 OpenAPI 1.4.0）。详见 ADR-0007。
- **已在 M4 落地并关闭**：C-06（以申请为中心，接受申请时同事务创建 `in_progress` BuildProject + 项目状态历史 + Wish `build_ready → building`，同 Brief 可多项目）；C-08（Brief 单行 + 不可变版本、完整字段校验、确认/发布/撤回/锁定/Markdown 导出、公开机会统一条件）；C-03 的 M4 部分（`ReadinessPolicy m4-v1` 由真实 Brief 计算 `mvp_scope_missing`/`acceptance_criteria_missing`/`brief_not_confirmed_public`，硬前提不可豁免）；C-04 的 M4 部分（Brief 与申请审批仅 `canManageWish`，平台 Moderator 不管理 Brief/申请，公开未归档 Wish 上 403、其余 404）；C-12 的 M4 部分（M4 12 个新路径/操作与 schema 冻结、`additionalProperties: false`）。详见 ADR-0006。
- **已在 M3 落地并关闭 M3 范围**：C-02（用户授权后 AT-008 已修订为 `submitted → triage → validating` 两步并补无权限断言，M3 按此实现）；C-03 的 M3 部分（`ReadinessPolicy m3-v1` 版本化、独立证据按不同已认证 actor 去重、高质量证据仅认 `verified` 且 `workflow_data` 且非 owner、硬前提不可豁免、平台 Moderator 例外被阻断时审计）；C-04 的平台治理部分（`/moderation` 仅公开需求与 public 证据、私有需求一律 404、`build_ready` 例外仅平台 Moderator）；C-11（8 类 payload strict、参与承诺类去重、五维 `rating`/`rationale`/`evidenceRefs` 三键与引用权限校验、`actual_payment` 拒绝）；C-12 的 M3 部分（9 组 M3 路由契约与错误响应冻结、证据幂等与 60 次/小时限流）；C-01/C-07/C-13 维持 M2 结论。以上详见 ADR-0005。
- **已在 M1 落地**：C-05（Auth.js 邮箱魔法链接 + `EmailProvider` 端口 + `auth_*` 表与 `app_users` 映射 + 邀请须登录且邮箱匹配、只存哈希，ADR-0003）；C-12 的 M1 部分（工作区/成员/邀请/所有权端点契约与统一错误包络）。
- **已在 M2 落地并关闭 M2 范围**：C-01（`current_solution` NOT NULL 2–2000，表单/服务/DB CHECK/OpenAPI 同步）；C-07（可见性仅走专用 `POST .../visibility`，`confirmPublicConsent===true` 强制，私有→公开与重新公开写入新的 `publicConsentAt` 且重新公开严格递增，公开→私有清空，CHECK 强制双向一致，`PATCH` strict 拒绝 `visibility`，预览与公开详情共用 `toPublicWishDetail` + `PublicWishContentView`）；C-13（`wish_categories` 表 + 10 个类别幂等种子、`sort` 白名单、分页 `total`/`items` 同事务一致、`pg_trgm` GIN + 转义 `ILIKE` 中文分词 AND 实测召回，首页无编造数字）；C-12 的 M2 部分（M2 7 路径契约与成功/错误 Schema 冻结、`Idempotency-Key` 哈希表与重放/冲突/429 `Retry-After` 持久化落地、严格 DTO `additionalProperties: false`）。以上详见 ADR-0004。
- **C-14 已在 2027-01-01 由 ADR-0009 关闭（工程实现）**：隐私政策/服务条款/内容与社区规范三页、全站入口与 SEO、账号数据导出、账号注销/匿名化、保留期限清理与文档/契约/测试均已完成；上线前仍建议运营方/法务复核文本（`docs/OPERATIONS.md` §7）。C-12 的 M6 部分已在 M6 关闭（ADR-0008）。**C-02、C-11（M3 范围）、C-06、C-08、C-09、C-10 与 C-12 的 M1–M6 部分均已关闭**。

### 3.1 需要在开工前确认的最小决策集

请确认下列推荐项，或指出需要改的地方：

1. **C-02**：以 PRD 状态机为准，把 AT-008 改成两步；不接受直接跳级。
2. **C-01**：当前解决办法保持必填，可填“目前没有解决办法”。
3. **C-05**：首发认证采用认证库的邮箱魔法链接；邀请接受必须登录并匹配邮箱。
4. **C-04**：角色矩阵、最后 Owner 保护，以及平台 Moderator 才有 `build_ready` 例外权。
5. **C-06**：接受申请后才创建项目；申请阶段不是持久化的 Build Project 状态。
6. **C-03 / C-08**：没有完整且确认公开的 Brief 不得进入 `build_ready`；无依据的“高质量证据”不能自行认定，采用显式验证状态和版本化策略。
7. **C-09 / C-10**：adopted 需要授权测试者实际试用且解决核心问题；提交交付时标 shipped，审核通过不等于 adopted。

未列出的技术实现选择可以在对应里程碑按本文方案落地；若某一条改变产品流程、验收口径或数据保留方式，则先更新文档再编码。

## 4. 目标目录结构

下面是**确认后**的目标结构，不是本次已经生成的目录。M0 只建立基础壳层；M1 增加认证、工作区与公共页面骨架；其余路由和模块按归属里程碑逐步创建，不提前实现业务。

```text
wish-to-ship/
├── app/
│   ├── (public)/
│   │   ├── layout.tsx                    # 公共页头和页脚
│   │   ├── page.tsx                      # 首页壳
│   │   ├── discover/page.tsx             # M2 才接入真实需求
│   │   ├── wishes/[slug]/page.tsx
│   │   ├── submit/page.tsx
│   │   ├── validated/page.tsx
│   │   ├── opportunities/
│   │   │   ├── page.tsx
│   │   │   └── [briefId]/page.tsx
│   │   └── shipped/page.tsx
│   ├── (auth)/sign-in/page.tsx
│   ├── (app)/
│   │   ├── layout.tsx                    # 已登录工作区壳层
│   │   ├── workspaces/[slug]/
│   │   │   ├── page.tsx                  # Overview
│   │   │   ├── wishes/...
│   │   │   ├── briefs/...
│   │   │   ├── builds/...
│   │   │   └── settings/members/page.tsx
│   │   └── builder/projects/[projectId]/page.tsx
│   ├── (governance)/admin/page.tsx
│   ├── api/
│   │   ├── auth/[...auth]/route.ts       # Auth.js 路由
│   │   └── v1/.../route.ts               # 契约化的 REST 端点
│   ├── health/route.ts
│   ├── layout.tsx
│   ├── globals.css
│   ├── not-found.tsx
│   └── error.tsx
├── components/
│   ├── ui/                               # 无业务语义的按钮、表单、对话框等
│   ├── layout/                           # 页头、页脚、移动导航、页面壳
│   ├── wish/                             # WishCard、StatusPill 等
│   ├── evidence/
│   ├── brief/
│   ├── build/
│   └── feedback/
├── modules/
│   ├── access/                           # actor、策略和资源授权
│   ├── auth/                             # 身份映射、会话到 actor
│   ├── workspace/
│   ├── wish/
│   ├── evidence/
│   ├── assessment/
│   ├── brief/
│   ├── build/
│   ├── feedback/
│   ├── notification/
│   ├── moderation/
│   └── audit/
├── lib/
│   ├── db/                               # Prisma 客户端与事务辅助
│   ├── auth/                             # Auth.js 配置
│   ├── http/                             # 错误包络、requestId、DTO 响应
│   ├── config/                           # 环境变量读取和运行时校验
│   ├── providers/                        # 邮件/存储/未来 AI 的端口适配器
│   └── observability/                    # 结构化日志、脱敏、健康检查
├── prisma/
│   ├── schema.prisma
│   ├── migrations/                       # 含手写 SQL 约束/索引，版本受控
│   └── seed.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── e2e/
│   └── support/                          # 真实测试库夹具、工厂、登录辅助
├── db/schema.sql                         # 交付包中的参考结构，不是运行时初始化脚本
├── docs/
│   ├── IMPLEMENTATION_PLAN.md            # 本文件
│   ├── IMPLEMENTATION_STATUS.md          # M0 完成后才创建并逐阶段更新
│   └── adr/                              # 跨里程碑的决定和修订记录
├── prototype/                            # 参考原型，不进入生产构建
├── compose.yaml                          # Web、PostgreSQL，以及后续本地邮件捕获器
├── .env.example
├── package.json
├── pnpm-lock.yaml
├── eslint / prettier / typescript / next / vitest / playwright 配置
└── README.md
```

### 4.1 模块内的依赖方向

```text
app/（页面、Route Handler）
  → modules/<领域>/application（用例、输入输出、事务边界）
      → domain（状态机、规则、纯函数） + ports（依赖的抽象）
      → infrastructure（Prisma 仓储、查询、外部 Provider 适配）
  → lib/（纯技术工具、配置、日志、HTTP 外壳）

components/ ← 页面提供的 view model；不直接访问数据库
```

一个模块内部可以用 `domain/`、`application/`、`infrastructure/`、`dto.ts`、`index.ts` 分层。`index.ts` 是模块对其他模块暴露的最小接口；别的模块不能导入其 ORM 仓储或内部表对象。领域规则不依赖 Next.js、Prisma 或厂商 SDK。Route Handler 只做协议解析、认证上下文接入、调用用例和响应映射，不承载业务判断。

## 5. 第一阶段实施计划（M0 → M1，均已完成；M2 也已完成）

### 5.1 第一阶段边界

建议把首个实施周期定义为 **M0，然后 M1**，分别完成、分别跑检查、分别更新状态。M0 交付可复现的工程基础；M1 交付身份、工作区/权限基础设施和公共页面骨架。M2 的 Wish 表单、搜索、公开详情等业务不在这一阶段。

这里的“公共页面骨架”只包括品牌、布局、导航、响应式、可访问组件和规范化的空状态；不得放入原型中的虚构统计、虚假需求卡片或可用但无后端的提交按钮。入口可以标注后续开放或导向登录，不能暗示数据已接入。

### 5.2 M0：工程基础

| 顺序 | 工作 | 完成标准 |
|---|---|---|
| M0-1 | 确认本文决策，记录认证/数据库的关键取舍到 ADR。 | 未决事项不会被悄悄写进代码；后续验收口径明确。 |
| M0-2 | 初始化 pnpm、Next.js App Router、严格 TypeScript、ESLint、Prettier、Tailwind、可访问组件基线和基础 UI 原语。 | 新环境可按文档安装；空白页可构建；格式化/Lint/类型检查通过。 |
| M0-3 | 配置本地运行环境：`.env.example`、运行时环境校验、Docker Compose 的 PostgreSQL 与应用、连接探测、迁移和 seed 命令。 | 新开发者按 README 的一条明确流程可启动；数据库连接失败有可操作提示；空库迁移和 seed 成功且 seed 可重复执行。 |
| M0-4 | 初始化 Prisma 和首个仅含基础设施的迁移；确定 Prisma 与手写 SQL 的分工、迁移/重置流程。 | 在真实 PostgreSQL 上验证迁移；不一次性把 M2–M5 的业务表全建出来，不把 `db/schema.sql` 当运行时脚本。 |
| M0-5 | 统一技术底座：`requestId`、错误包络、日志脱敏、根布局/错误页/404、基础路由约定、配置与 Provider 边界骨架。 | 故意触发未知错误时不泄露堆栈/SQL；每个响应有 requestId；核心层不导入厂商 SDK。 |
| M0-6 | Vitest、测试数据库夹具、Playwright 冒烟测试、基础 CI（格式化、Lint、类型、单元/集成、E2E）。 | 本地和 CI 都能运行；CI 使用真实 PostgreSQL；不从开发机隐式读取配置或密钥。 |
| M0-7 | README 的新开发者路径、脚本说明；写 `docs/IMPLEMENTATION_STATUS.md`。 | 记录完成项、未完成项、命令结果、风险、M1 下一步；全部 M0 关口通过后才进入 M1。 |

M0 不实现认证页面、工作区业务或任何 Wish API。可以暂时没有业务表；M0 的 seed 不创建真实用户或伪造市场数据。

### 5.3 M1：身份、工作区、权限与公共骨架

| 顺序 | 工作 | 完成标准 |
|---|---|---|
| M1-1 | 按确认的认证方案接入成熟认证库；设计身份表与 App User Profile 的映射、会话到 actor 的服务端读取。 | 能注册/登录/退出（魔法链接的本地捕获流程可验证）；未登录不能调用写入；会话、Cookie、CSRF 由认证库处理；不在日志中输出原始令牌或邮箱全文。 |
| M1-2 | 建 `app_users`、`workspaces`、`workspace_memberships`、`workspace_invitations` 及本阶段审计所需迁移。加入业务需要的约束与历史保护。 | 创建者与 Owner 关系一致；每工作区每人唯一角色；最后一名 Owner 不能移除/降级；邀请只存哈希、有过期和单次使用；跨表变化可回滚。 |
| M1-3 | 实现工作区用例：创建、按成员身份读取、成员列表、邀请、接受、角色更改/移除与所有权转移的基本边界。 | 所有权限由服务端判断；非成员不能凭 slug、ID 或前端参数读工作区；邀请收件邮箱必须与登录身份匹配；重复/过期/已接受 Token 有确定结果。 |
| M1-4 | 建立统一的 Actor Context 和资源授权策略；私有资源查询在仓储/查询层就带租户范围。 | 不是“先查全表再在 UI 隐藏”；跨工作区读取返回不可区分的失败结果；审计记录 actor、对象、动作、时间和必要摘要。 |
| M1-5 | 公共布局和首页骨架：品牌色、导航（Discover、Validated、Build Opportunities、Shipped、提交入口的适当入口状态）、响应式页头、页脚、移动导航、空状态、表单原语和焦点/标签基线。 | 匿名可访问；桌面和 390px 左右窄屏可用；无假数据；实现是组件化代码，不是把 `prototype/index.html` 放入 iframe 或复制其脚本。 |
| M1-6 | 登录、创建/切换工作区、Overview 空态、成员与角色页面。 | 页面只展示当前 actor 有权看到的工作区数据；不能管理所有者或跨工作区；不由 UI 承担授权。 |
| M1-7 | 单元/集成/E2E 测试：角色矩阵、租户隔离、邀请生命周期、最后 Owner 保护、公共壳匿名访问、登录后工作区导航、关键错误格式。 | 成功和拒绝路径都有断言；权限测试直接在服务端用例/HTTP 层覆盖，不能只做点击测试。 |
| M1-8 | 运行全部检查，更新 `docs/IMPLEMENTATION_STATUS.md`，列出 M2 的前置决定和未完成项。 | M1 关口通过后再申请进入 M2；未通过的项目不能以“下一阶段再修”带过。 |

### 5.4 两个关口的检查要求

每个里程碑结束执行并在状态文档记录实际命令、结果和时间：

```text
formatter check → lint → typecheck → unit → integration（真实 PostgreSQL）
→ 受影响流程的 Playwright E2E → 迁移/seed 验证 → 安全与隐私复核
```

- M0 必须验证：全新环境从安装到启动、空库迁移、seed 重复执行、无泄漏的统一错误、公共壳 E2E 冒烟、生产构建。
- M1 必须验证：邀请与成员变更、跨用户/跨工作区拒绝、最后 Owner 保护、公开页匿名访问、登录状态下的工作区操作、审计记录；补充 CSRF/会话和日志脱敏检查。
- M2（2026-12-30 已执行并通过本地关口）：公开/私有 DTO 11/17/26 字段白名单、跨工作区与退出成员 404、公开显式同意与重新公开新同意时间戳/转私有清空、中文分词搜索/精确标签/类别/公开状态白名单/排序/分页一致性、strict PATCH 拒绝 `visibility`/`status`、专用归档与历史/审计、幂等重放/冲突与 429 `Retry-After`、移动端导航与可访问表单错误；含带/无 `.env` 构建、fresh 空库迁移 + seed×2 与 `E2E_PORT=3100` E2E。实际记录见 `docs/IMPLEMENTATION_STATUS.md`。
- E2E 使用真实测试数据库和受控测试身份。测试辅助入口只能在测试配置启用，不能以“方便测试”为由在生产开放免认证入口。
- P0 验收是最终关口；M1 只覆盖与成员/工作区有关的验收项。AT-021 可在 M1 通过；AT-002/003 需要 M2 的真实 Wish 数据后再通过，不能让 M1 用占位页面冒充。
- 如果某项检查失败：修复并重跑受影响检查；无法修复则记录在状态的“未完成/风险”中，不勾选完成。所有实际结果照实记录，不写未运行的命令。

### 5.5 预计投入与不提前做的事

- M0 约 1–2 个开发日；M1 约 2–3 个开发日。认证接入、邀请邮件和跨租户测试有不确定性，实际以关口结果为准，不用赶日期牺牲权限测试。
- 第一阶段不创建 Wish/Evidence/Brief/Build 的表或端点；不接真实邮件厂商的生产密钥；不接 AI；不做支付、计费、部署自动化或公开案例页。
- 原型里的导航可以在 M1 以“未来页面/空状态”呈现，但搜索、筛选、提交、参与验证等交互必须等到对应业务里程碑，避免一个有按钮却无真实持久化的假功能。

## 6. 数据库、API、前端页面与后端模块的依赖关系

### 6.1 依赖规则

1. **数据库是事实存储，不是 API 契约。** 表由领域模块拥有；跨模块读取走应用服务的公开接口或专用查询，不直接拼对方的 ORM 对象。约束由迁移维护，DTO 不因新增列自动暴露。
2. **后端模块定义业务动作和可返回的 view model。** API 是模块用例的 HTTP 适配层；前端依赖已发布的 DTO 和错误码，不依赖表名/Prisma 类型。每个里程碑先冻结该段契约再改 UI。
3. **页面只依赖两类能力：** 服务端授权查询（读）和本应用 `/api/v1`（写）。任何“可执行动作”来自服务端判断，前端不自行复制状态机；按钮隐藏只是体验优化。
4. **公共和私有读模型分开。** 公共发现列表、公共详情、工作区详情分别构造，不能先拿到私有实体再用前端删字段。摘要数来自符合同意和可见性规则的证据。
5. **横切依赖方向固定：** 业务模块依赖 access/audit 的抽象（或由用例编排），Provider 依赖端口定义；基础配置、数据库和日志不反向依赖业务模块。通知由业务事件驱动，不反过来决定状态。

### 6.2 里程碑依赖矩阵

| 里程碑 | 后端模块与主要表 | API 能力 | 依赖它的页面 | 主要前置依赖 |
|---|---|---|---|---|
| M0 | 工程/数据库基础设施；仅建底座迁移，不落业务实体 | 健康检查；统一错误外壳 | 根布局、基础首页壳 | 决策确认、环境和迁移工具 |
| M1 | auth、workspace、access、audit；`app_users`、工作区/成员/邀请、审计 | 认证路由；创建/查看工作区、邀请/接受、成员角色管理、工作区 overview | 登录、工作区 Overview/Members/Settings 壳、公共布局 | M0 基础、认证方案确认；数据库唯一/角色约束 |
| M2（已完成） | wish + access/audit；`wishes`、`wish_status_history`、分类/标签支持 | 公共 Wish 列表/详情；登录用户创建/编辑；有限的服务端状态入口；搜索、筛选、分页 | Discover、公共详情、提交页、工作区 Wish 列表/详情 | M1 actor/策略；C-01/C-07 裁决；搜索与分类方案 |
| M3 | evidence、validation、assessment + wish 状态服务 + moderation；`evidence`、`validation_activities`、`opportunity_assessments` | 添加证据、分诊/状态转换、五维评估、审核列表/动作 | 公共证据摘要、工作区验证/评估页、基础审核后台 | M2 Wish；C-02/C-03/C-04/C-11 裁决；审计事务 |
| M4 | brief、build 申请/项目 + 通知端口；`briefs`、`brief_versions`、`build_applications`、`build_projects`（及项目历史） | Brief 读取/编辑/确认/发布/版本/Markdown；公开机会列表/详情；申请与决定 | 工作区 Brief 编辑/导出、Build Opportunities 列表/详情/申请、My Builds | M3 评估/证据；C-06/C-08 裁决；公开授权和确认 |
| M5 | build 交付/更新、feedback、notification；`build_updates`、`deliveries`、`adoption_feedback`、测试者授权 | 进度更新、交付提交/审核、试用反馈、采用转换、公开 Shipped 案例（仅授权字段） | Build Project 详情、交付/审核、试用反馈、Shipped 页 | M4 项目；C-09/C-10 裁决；通知和授权测试者数据 |
| M6 | 横切加固：rate limit、幂等记录、审计、健康指标；可能的任务记录 | 全路径错误/速率限制/健康检查、完整契约与安全回归 | 所有页面的 SEO/noindex、移动端和可访问性收尾 | M0–M5；上线前治理与文档审查 |

### 6.3 几条不能倒置的关键依赖

- **Brief 不能早于 Wish 的验证结论。** M3 先能证明证据和评估，M4 才能把 `brief_draft/build_ready` 的完整条件打开；M3 不应为了让页面能跑而放宽状态机。
- **申请不能直接创建已认领的项目。** `BuildApplication` 的 pending 状态先存在；负责人接受时的授权判定依赖 Brief 的公开确认和当前用户角色，随后才创建项目、更新 Wish、写历史和通知。
- **Delivery 不能直接推出 adopted。** adopted 依赖 Delivery → 测试者授权 → 反馈（试用且解决）的服务端检查。谁有权反馈、谁有资格确认，必须先由数据模型表达，不能信客户端字段。
- **公共页面不能依赖私有读模型。** 公共列表/详情从公共查询开始过滤；工作区页面复用组件但使用独立授权查询。共用 DTO 时必须先证明其所有字段允许公开。
- **Provider 依赖业务端口，业务不依赖 Provider。** 邮件/存储（以及未来 P1 的 AI）可替换；没有模型、邮件或存储密钥时，核心读取和人工流程仍可工作（邀请/登录的实际邮件投递除外，开发用本地捕获器）。

## 7. 当前下一步（M0–M6 与 C-14 已完成本地关口；部署与法务复核待做）

M0–M6 与 C-14 已按已接受 ADR 全部实现并通过本地关口验收（M2–M6 与 C-14 已推送远端且 GitHub Actions CI run #10 通过；容器运行时、真实 Resend 投递与上线前人工复核/部署配置未完成）：

1. **M6 已完成**：`email_outbox` 与 `rate_limit_counters` 迁移、6 类通知邮件 outbox（重试退避、脱敏、内部 worker 路由、`pnpm email:outbox`）、8 条按 actor 限流、申请/交付/反馈 `Idempotency-Key`、`robots.txt`/`sitemap.xml`/metadata/canonical/`aria-current`、`docs/OPERATIONS.md`、OpenAPI 1.5.0 与 `db/schema.sql`；记录于 `docs/IMPLEMENTATION_STATUS.md` 与 ADR-0008。C-12 的 M6 部分已关闭。
2. **C-14 已完成（2027-01-01，ADR-0009）**：`/privacy` `/terms` `/guidelines` 三页（`lib/legal/documents.ts` 单一来源）、全站入口与 sitemap/robots、`/account`、`GET /api/v1/account/export`、`POST /api/v1/account/delete`、`lib/legal/retention.ts` + `runRetentionCleanup` + `POST /api/internal/retention/cleanup` + `pnpm retention:cleanup`、`account.export`/`account.delete` 限流、OpenAPI 1.6.0、`docs/OPERATIONS.md` §3.4 与测试；无新迁移。C-14 冲突条目关闭。
3. **上线前人工与部署事项**：法律文本由运营方/法务复核；真实 Resend/SMTP 投递与退信观测；设置 `EMAIL_WORKER_TOKEN` 并配置 outbox（每分钟）与 retention（每日）调度；在有 Docker 的环境补验 `docker compose up --build`、容器迁移与 `/health`；确认生产 https `APP_URL` 使 `robots.txt`、`sitemap.xml`、canonical 与邮件链接正确；备份还原演练；评估 ICP/公安备案与邮件实名/模板审核。不做未授权的 P1/P2（支付、AI、公开开发者信用分等）。
4. **推送（M2–M6 与 C-14 已完成）**：2027-01-01 经用户授权推送 `origin/main`；run #7（`148c446`）因集成测试硬编码链接在 CI 失败，修复 `c3b3a47` 后 run #8 `success`。2027-01-02 经用户授权推送 C-14 `db4e9c4` 与 CI action 升级 `7b59e7e`（4 个 action 升至 node24 版本，消除 Node.js 20 弃用警告），run #10 `success` 且 0 annotation。后续推送仍需用户明确授权。
5. 若用户授权新范围或修改法律/保留文本：先冻结范围与契约并列出文件/迁移/测试计划，再按“单段验收 + 更新状态文档 + 本地 Conventional Commit（不 `git push`）”推进。
