# Wish-to-Ship 验收标准与测试场景

版本：1.0.0 | 日期：2026-12-21

## 1. 测试数据角色

准备以下测试用户：
- Alice：普通用户/需求提出者；
- Bob：另一个普通用户；
- Chen：工作区 A 的 Owner；
- Dana：工作区 A 的 Member；
- Evan：工作区 B 的 Owner；
- Frank：Builder；
- Moderator：平台审核员。

准备工作区 A、工作区 B，以及公开需求 W-PUBLIC、工作区 A 私有需求 W-PRIVATE-A。

## 2. P0 功能验收

### AT-001 公开需求可浏览

Given 未登录访客访问 Discover  
When 页面加载  
Then 访客可看到公开需求列表、标题、摘要、类别、状态和证据摘要；不得看到邮箱、内部评论或私有附件。

### AT-002 私有需求不可被匿名访问

Given W-PRIVATE-A 属于工作区 A  
When 未登录用户直接访问其详情 URL 或 API  
Then 返回 404 或统一无权限结果，不泄漏该资源存在性。

### AT-003 跨工作区隔离

Given Dana 是工作区 A Member，Evan 是工作区 B Owner  
When Dana 将请求中的 wish_id 替换成工作区 B 的资源 ID  
Then 请求失败，响应不包含目标资源标题、描述、附件或成员信息。

### AT-004 提交需求必填校验

Given Alice 已登录  
When 她提交缺少标题、问题描述或目标场景的需求  
Then 前端显示字段错误，服务端也拒绝无效请求。

### AT-005 公开/私有预览

Given Alice 创建需求  
When 选择 Public  
Then 页面显示将公开的字段预览和隐私提示；切换 Private 后提示仅所属工作区/本人可访问。

### AT-006 联系方式不公开

Given Alice 提交公开需求且账户有邮箱  
When 访客查看公开详情或调用公共 API  
Then 响应中不存在 email、phone、private_contact 或 auth identity 字段。

### AT-007 证据类型和同意状态

Given Alice 在 Wish 上添加试用意愿和样本提供意愿  
When 提交证据  
Then 保存 evidence_type、actor、consent_scope、verification_status 和 created_at；默认不公开样本原件。

### AT-008 分诊和状态机

Given 需求处于 submitted  
When 有权限用户（创建者、Workspace Owner/Admin 或公开需求平台 Moderator）先将其 transition 到 triage，再 transition 到 validating  
Then 两步均同时更新状态与 wish_status_history 并写审计，且直接从 submitted 跳到 validating 被拒绝；无权限用户尝试上述任意一步转换时均被拒绝（403 或不可见 404），状态与历史不变。

### AT-009 建造准入

Given Wish 缺乏场景、没有独立证据且没有验收标准  
When 用户尝试转换为 build_ready  
Then 服务端拒绝并返回缺少条件列表。

### AT-010 管理员例外

Given 管理员决定例外放行  
When 提交目标状态 build_ready 和例外理由  
Then 允许状态转换并将理由写入审核历史与审计日志。

### AT-011 机会评估可解释

Given 管理员填写五维评估  
When 保存  
Then 每个维度都保存 rating、rationale 和 evidence_refs；页面显示理由，不只显示单一总分。

### AT-012 Brief 完整性

Given 已验证需求  
When 创建并发布 Brief  
Then Brief 至少包含问题、目标用户、MVP 范围、非目标、验收标准、风险；缺字段不能发布。

### AT-013 Markdown 导出

Given Brief 已保存  
When 用户点击导出  
Then 导出的 Markdown 包含 Brief 标题、版本、范围、非目标、验收条件和证据摘要，不包含无权查看的私人字段。

### AT-014 建造机会公开条件

Given Brief 为 draft 或私有  
When Builder 浏览公开 Build Opportunities  
Then 该 Brief 不出现；只有被确认公开且状态为 build_ready 的需求可出现。

### AT-015 承接申请与负责人审批

Given Frank 申请承接一个公开 Brief  
When 申请成功  
Then BuildApplication 状态为 pending，不代表已经被认领；负责人接受后 BuildProject 才进入 in_progress。

### AT-016 进度更新

Given BuildProject 为 in_progress  
When Builder 提交进度  
Then 创建 BuildUpdate，记录作者、时间和内容；未授权用户不能更新。

### AT-017 交付提交

Given Builder 已被接受  
When 提交 demo/source/release/docs 链接和说明  
Then Delivery 状态为 submitted；链接格式校验且安全展示。

### AT-018 交付不等于采用

Given Delivery 已提交  
When 未有人试用就尝试将 Wish 转为 adopted  
Then 服务端拒绝。

### AT-019 试用反馈

Given 原始需求者收到试用通知  
When 其提交是否解决问题、试用情况和反馈内容  
Then 创建 AdoptionFeedback，并保留与 Delivery/Wish 的关联。

### AT-020 adopted 条件

Given 至少一位授权测试用户提交试用反馈且表示方案解决核心问题  
When 负责人执行 adopted 转换  
Then 转换成功并记录反馈引用；若反馈为未解决，则不可标记 adopted。

### AT-021 工作区成员管理

Given Chen 是工作区 A Owner  
When 邀请 Dana 并将其角色设为 Member  
Then Dana 可访问工作区 A 授权页面；不能管理所有者或访问其他工作区。

### AT-022 状态历史与审计

Given Wish 的状态、可见性或权限发生变化  
When 修改成功  
Then 保存 actor、action、entity、timestamp 和必要的变更摘要。

### AT-023 搜索与过滤

Given 有多个公开 Wish  
When 访客搜索关键词并按状态/类别过滤  
Then 返回结果只包含公开资源，分页和总数行为一致。

### AT-024 删除/归档

Given Wish 所有者请求归档  
When 操作成功  
Then 公开列表不再展示该需求（除非产品明确展示归档状态），历史记录保留。

### AT-025 错误格式

Given API 请求缺少字段、权限不足或资源不存在  
When API 返回错误  
Then 使用统一错误结构并包含 requestId，不泄露堆栈和 SQL。

## 3. P0 端到端主流程

1. Alice 注册并创建公开 Wish。
2. 访客能够发现 Wish，但无法看到 Alice 的邮箱。
3. Alice 添加样本/访谈/试用意愿证据。
4. Moderator 或 Workspace Admin 分诊并进入 validating。
5. 负责人完成机会评估，创建 Brief 并补全验收标准。
6. Brief 被确认公开，进入 Build Opportunities。
7. Frank 提交承接申请，负责人接受。
8. Frank 更新进度并提交 Delivery。
9. Alice 打开交付物并提交试用反馈。
10. 如果反馈满足采用条件，Wish 转为 adopted；否则保持 shipped 或重新进入 building。

## 4. 安全测试清单

- [ ] 未登录访问私有资源；
- [ ] 用户 A 访问用户 B 的私有 Wish；
- [ ] 工作区 A 成员访问工作区 B；
- [ ] 普通用户调用管理员状态转换；
- [ ] Builder 修改未被接受的 BuildProject；
- [ ] 公共 API 序列化时检查 PII 字段；
- [ ] Markdown/XSS 输入清理；
- [ ] 外链 scheme 限制（仅允许 http/https）；
- [ ] 文件上传 MIME、扩展名、大小限制（如启用）；
- [ ] LLM Provider 默认不接收私有内容；
- [ ] 速率限制和重复请求幂等；
- [ ] 日志无密码、Token、私人邮箱和完整私有需求文本。

## 5. 发布阻断项

以下任意一项不满足，不得公开上线：
- 私有数据越权访问；
- 联系方式或附件在公共页面泄露；
- 状态机可被普通用户绕过；
- 认证和会话存在严重安全问题；
- 生产数据库无备份方案；
- 用户无法知道其需求是否公开；
- 关键路径没有错误处理和监控；
- 未完成隐私政策、服务条款、内容审核规范和数据删除说明的必要审查。
