import type { Metadata } from "next";

import {
  LegalDocument,
  LegalList,
  LegalSection,
} from "@/components/legal/legal-document";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS,
  LEGAL_JURISDICTION,
  LEGAL_OPERATOR_NAME,
  LEGAL_OPERATOR_ROLE,
} from "@/lib/legal/documents";
import { getActor } from "@/modules/auth/actor";

export const metadata: Metadata = {
  title: "内容与社区规范",
  description:
    "Wish to Ship 内容与社区规范：真实具体、证据诚实、隐私脱敏、禁止内容、审核处置与举报渠道。",
  alternates: { canonical: "/guidelines" },
};

export const dynamic = "force-dynamic";

export default async function GuidelinesPage() {
  const actor = await getActor();

  return (
    <LegalDocument
      actor={actor}
      title="内容与社区规范"
      intro={
        <>
          本规范适用于公开需求、证据、Brief、承接申请、进度更新、交付说明、试用反馈及其他提交内容。核心原则是：真实、具体、尊重、可核验。
        </>
      }
    >
      <LegalSection id="truthful" title="一、真实具体">
        <LegalList
          items={[
            "描述谁遇到了什么问题、在什么场景发生、发生频率与当前解决办法，避免只写口号或笼统的产品创意。",
            "证据要诚实：不得虚构样本、访谈、工作流数据或付费意愿声明。证据不是投票，数量不代替人工核验。",
            "试用反馈必须由授权测试者本人在真实试用后提交，禁止代填、刷评、诱导或虚假正向反馈。",
          ]}
        />
      </LegalSection>

      <LegalSection id="privacy" title="二、保护隐私与他人权利">
        <LegalList
          items={[
            "不要公开真实客户姓名、邮箱、电话、住址、工号、合同、内部数据或未脱敏样本；必要时先匿名化、脱敏或聚合。",
            "提交的链接仅限你有权分享的内容，不侵权、不泄露商业秘密。",
            "公开前请再次核对公开字段预览与公开同意确认；不在公开内容中粘贴自己或他人的敏感个人信息。",
          ]}
        />
      </LegalSection>

      <LegalSection id="prohibited" title="三、禁止内容与行为">
        <LegalList
          items={[
            "违反法律法规、淫秽色情、暴力、恐怖主义、诈骗、赌博、侵权内容；不得涉及未成年人性化或剥削。",
            "骚扰、歧视、仇恨言论、人身攻击、人肉搜索或恶意公开他人信息。",
            "垃圾广告、恶意引流、虚假宣传、冒充他人或平台，恶意刷申请、交付、反馈或通知。",
            "恶意代码、网络攻击、未授权安全测试或漏洞利用、爬虫滥用，以及绕过限流、权限或幂等保护的行为。",
          ]}
        />
      </LegalSection>

      <LegalSection id="moderation" title="四、审核与处置">
        <LegalList
          items={[
            "平台审核员仅处理公开需求相关的审核事务（公开证据核验、状态流转审核与机会评估例外审核），可要求补充修改、驳回或下架公开需求、移除违规内容、限制相关功能或账号。",
            "审核并非对内容合法性、真实性或质量的担保；平台在知悉明显违规或违法内容后会依法处理。",
            "证据核验由人工完成；平台不会把证据数量、意愿表态或反馈数量展示为经核实的市场统计。",
          ]}
        />
      </LegalSection>

      <LegalSection id="report" title="五、举报与申诉">
        <p>
          如发现违规内容，或对处置有异议，请通过{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>{" "}
          联系我们，说明相关页面链接与理由；我们会在合理期限内处理并回复。涉及个人信息的权利行使，见《隐私政策》说明。
        </p>
      </LegalSection>

      <LegalSection id="effective" title="六、版本与生效">
        <p>
          本规范与《服务条款》同时生效，适用 {LEGAL_JURISDICTION}。运营方为
          {LEGAL_OPERATOR_ROLE} {LEGAL_OPERATOR_NAME}（{LEGAL_CONTACT_EMAIL}
          ）。相关规则见《{LEGAL_DOCUMENTS.terms.title}》与《
          {LEGAL_DOCUMENTS.privacy.title}》。
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
