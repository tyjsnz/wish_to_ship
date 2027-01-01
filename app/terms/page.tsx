import type { Metadata } from "next";
import Link from "next/link";

import {
  LegalDocument,
  LegalList,
  LegalSection,
  linkClassName,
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
  title: "服务条款",
  description:
    "Wish to Ship 服务条款：服务说明、账号、用户内容与公开许可、可接受使用、审核、责任与争议解决。",
  alternates: { canonical: "/terms" },
};

export const dynamic = "force-dynamic";

const privacyDoc = LEGAL_DOCUMENTS.privacy;
const guidelinesDoc = LEGAL_DOCUMENTS.guidelines;

export default async function TermsPage() {
  const actor = await getActor();

  return (
    <LegalDocument
      actor={actor}
      title="服务条款"
      intro={
        <>
          欢迎使用 Wish to
          Ship。请仔细阅读本服务条款（下称“本条款”）。登录或使用本服务，即表示你已阅读、理解并同意本条款以及{" "}
          <Link className={linkClassName} href={privacyDoc.path}>
            《{privacyDoc.title}》
          </Link>{" "}
          与{" "}
          <Link className={linkClassName} href={guidelinesDoc.path}>
            《{guidelinesDoc.title}》
          </Link>
          。如不同意，请停止使用。
        </>
      }
    >
      <LegalSection id="agreement" title="一、协议构成与接受">
        <p>
          本条款连同《隐私政策》《内容与社区规范》构成你与本服务运营方之间的完整协议。运营方为
          {LEGAL_OPERATOR_ROLE} {LEGAL_OPERATOR_NAME}，联系邮箱{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>。
          如你是代表组织使用本服务，你确认已获得该组织的授权。
        </p>
      </LegalSection>

      <LegalSection id="service" title="二、服务说明">
        <LegalList
          items={[
            "本服务提供从真实问题到被采用产品的协作流程：发现与提交问题、收集与核验证据、机会评估、编写 Brief、公开建造机会、承接申请与项目、进度更新、交付与审核、试用反馈、采用与公开案例，以及站内通知与相关邮件提醒。",
            "本服务不提供支付、托管、担保或交易撮合；不代表平台雇佣、代理或背书任何用户，不保证需求会被承接、被解决或被采用，也不保证任何交付物的质量、适用性或商业结果。",
            "证据核验、机会评估、Brief 与反馈等不构成法律、财务、投资或专业建议；涉及重大决策请自行取得专业意见。",
            "本服务是开源项目（Apache-2.0）。由其他主体自部署时，该部署的实际运营方以部署方公示为准。",
          ]}
        />
      </LegalSection>

      <LegalSection id="account" title="三、账号与登录">
        <LegalList
          items={[
            "你使用有效邮箱通过一次性魔法链接登录，无需设置密码。请确保你对该邮箱的控制权，不向他人转发或共享登录链接；通过你账号进行的操作由你负责。",
            "你可随时在「账号与数据」页注销账号。注销后原邮箱可重新注册全新账号，但不会恢复旧账号的任何数据。",
            "工作区邀请与成员权限由工作区所有者/管理员管理；平台审核员仅处理公开需求相关的审核事务，不得滥用权限。",
          ]}
        />
      </LegalSection>

      <LegalSection id="content" title="四、用户内容与许可">
        <LegalList
          items={[
            "你对自己提交的内容保留权利。为提供、存储、展示、备份与改进本服务，你授予运营方一项在提供服务所必需范围内的非独占、免费许可，并可转授权给必要的技术服务商（如邮件服务商、托管方）。",
            "你声明对你提交的内容拥有合法权利，且不侵犯他人隐私、知识产权或其他权益。",
            "你明确同意公开的内容（如公开需求、公开 Brief、公开案例）可被任何访客、搜索引擎访问、链接与引用；公开内容不包含你的邮箱、联系方式或工作区私密信息。",
            "公开内容可随时转为私有或归档（公开链接立即失效），但已被第三方缓存、复制或另行保存的内容无法保证撤回。",
            "请勿在内容中提交他人个人信息或机密信息。公开证据摘要只展示经公开授权的聚合计数，不展示证据正文、来源或身份。",
          ]}
        />
      </LegalSection>

      <LegalSection id="acceptable-use" title="五、可接受使用与内容规范">
        <LegalList
          items={[
            "遵守适用法律法规与《内容与社区规范》，如实描述问题与证据，不虚构样本、访谈、数据或付费意愿。",
            "证据不是投票，数量不代替人工核验；试用反馈必须由授权测试者在真实试用后本人提交，不得代填、诱导或刷正向反馈。",
            "不得提交违法、侵权、骚扰、歧视、仇恨、诈骗、垃圾广告、恶意代码或虚假信息；不得冒充他人或平台。",
            "不得滥用本服务：不得绕过限流、权限或幂等保护，不得进行未授权的安全测试、漏洞利用或爬虫滥用。",
          ]}
        />
      </LegalSection>

      <LegalSection id="moderation" title="六、内容审核与处置">
        <LegalList
          items={[
            "平台审核员可审核公开需求（含公开证据核验、状态流转审核与机会评估例外审核），并可要求补充修改、驳回或下架公开需求、移除违规内容、限制相关功能或账号。",
            "审核不保证事先发现全部违规内容，也不构成对内容合法性、真实性或质量的担保；平台在知悉明显违规或违法内容后会依法处理。",
            "如你对处置有异议，可通过联系邮箱提出申诉；我们会按合理期限处理并回复。",
          ]}
        />
      </LegalSection>

      <LegalSection id="ip" title="七、知识产权与开源">
        <LegalList
          items={[
            <>
              本服务的源码遵循 Apache-2.0 许可（见仓库{" "}
              <code className="rounded bg-paper px-1 py-0.5 text-xs">
                LICENSE
              </code>
              ）；“Wish to Ship”名称与标识仅用于识别本服务，不授予额外商标许可。
            </>,
            "本条款不改变你依开源许可或法律享有的权利。",
            "你提出的产品反馈与建议可被运营方无偿用于改进本服务，不因此对你承担义务或与你分享收益。",
          ]}
        />
      </LegalSection>

      <LegalSection id="third-parties" title="八、第三方服务与链接">
        <p>
          你提交的作品、项目或交付链接可能指向第三方网站或服务，其内容与规则由该第三方负责，你应自行评估风险。邮件发送依赖部署方配置的邮件服务商，其可用性可能影响通知到达时间；站内通知不受影响。
        </p>
      </LegalSection>

      <LegalSection id="liability" title="九、免责与责任限制">
        <LegalList
          items={[
            "本服务按“现状”和“可用”基础提供，不保证不中断、无错误或完全满足你的特定目的；安全与备份措施见运维文档。",
            "在法律允许的范围内，运营方不对因使用或无法使用本服务导致的间接损失、利润或机会损失、用户内容损失或交付物质量承担赔偿责任；适用法律不允许限制的除外。",
            "你应自行判断并承担公开内容、承接与交付行为的风险，不要在公开内容中粘贴敏感个人信息。",
          ]}
        />
      </LegalSection>

      <LegalSection id="termination" title="十、终止">
        <LegalList
          items={[
            "你可随时停止使用并注销账号。",
            "如你违反本条款或适用法律，运营方可中止或终止向你提供全部或部分服务，并视情况通知；紧急或法律要求的情形除外。",
            "终止后，我们按《隐私政策》处理你的信息；已经产生的法律义务与责任不因终止而免除。",
          ]}
        />
      </LegalSection>

      <LegalSection id="changes" title="十一、条款变更">
        <p>
          本条款更新后会在本页发布并更新版本号与生效日期；重大变更会在页面醒目位置提示。如变更后你继续使用本服务，视为接受更新后的条款；如不同意，请停止使用并注销账号。
        </p>
      </LegalSection>

      <LegalSection id="law" title="十二、适用法律与争议解决">
        <p>
          本条款适用 {LEGAL_JURISDICTION}
          。因本条款或本服务产生的争议，双方应先友好协商；协商不成的，任何一方可向运营方住所地有管辖权的人民法院提起诉讼。
        </p>
      </LegalSection>

      <LegalSection id="contact" title="十三、联系方式">
        <p>
          运营方：{LEGAL_OPERATOR_NAME}（{LEGAL_OPERATOR_ROLE}）。联系邮箱：
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>。
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
