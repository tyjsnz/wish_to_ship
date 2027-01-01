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
  LEGAL_EFFECTIVE_DATE,
  LEGAL_JURISDICTION,
  LEGAL_OPERATOR_NAME,
  LEGAL_OPERATOR_ROLE,
  LEGAL_VERSION,
} from "@/lib/legal/documents";
import { RETENTION_DAYS } from "@/lib/legal/retention";
import { getActor } from "@/modules/auth/actor";

export const metadata: Metadata = {
  title: "隐私政策",
  description:
    "Wish to Ship 如何收集、使用、公开、保留与保护你的个人信息，以及如何导出数据、注销账号。",
  alternates: { canonical: "/privacy" },
};

export const dynamic = "force-dynamic";

const termsDoc = LEGAL_DOCUMENTS.terms;
const guidelinesDoc = LEGAL_DOCUMENTS.guidelines;

export default async function PrivacyPage() {
  const actor = await getActor();

  return (
    <LegalDocument
      actor={actor}
      title="隐私政策"
      intro={
        <>
          本政策说明 Wish to
          Ship（下称“本服务”）如何收集、使用、保存、公开和保护你的个人信息，以及你如何行使相关权利。使用本服务前请阅读本政策；如不同意，请勿登录或使用本服务。
        </>
      }
    >
      <LegalSection id="scope" title="一、适用范围与运营方">
        <p>
          本政策适用于由{LEGAL_OPERATOR_ROLE} {LEGAL_OPERATOR_NAME}
          （下称“运营方”或“我们”）运营的 Wish to Ship
          服务，包括网站页面、接口与通知邮件。
        </p>
        <LegalList
          items={[
            <>
              <strong>运营方：</strong>
              {LEGAL_OPERATOR_NAME}（{LEGAL_OPERATOR_ROLE}）
            </>,
            <>
              <strong>联系邮箱：</strong>
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
                {LEGAL_CONTACT_EMAIL}
              </a>
            </>,
            <>
              <strong>适用法律：</strong>
              {LEGAL_JURISDICTION}
            </>,
            <>
              <strong>生效版本：</strong>v{LEGAL_VERSION}，生效日期{" "}
              {LEGAL_EFFECTIVE_DATE}
            </>,
          ]}
        />
        <p>
          本服务是开源项目（Apache-2.0）。若由其他主体自行部署运营，实际运营方以该部署的公示为准，本政策描述的系统行为保持一致。
        </p>
      </LegalSection>

      <LegalSection id="data" title="二、我们处理哪些信息">
        <LegalList
          items={[
            <>
              <strong>账号信息：</strong>
              邮箱地址（用于一次性魔法链接登录，不设置密码）、显示名；如你提供，还包括头像地址与个人简介。
            </>,
            <>
              <strong>登录与安全信息：</strong>
              维持登录状态所必需的会话 Cookie、账号与会话标识、请求
              ID、服务运行日志。日志不记录密码、令牌或完整私有需求文本。
            </>,
            <>
              <strong>你主动提交的内容：</strong>
              工作区名称与描述、成员邮箱与角色、工作区邀请；需求（标题、问题描述、目标用户、使用场景、发生频率、当前解决办法、期望结果、影响说明、类别、标签）；证据与核验记录；机会评估；Brief
              及其版本；承接申请；项目进度更新；交付说明与链接；试用反馈；测试者授权；关键操作产生的审计记录。
            </>,
            <>
              <strong>公开内容：</strong>
              只有你明确勾选公开同意后，需求才会出现在公开市场、公开详情页与站点地图中。公开字段包括标题、问题描述、目标用户、使用场景、当前解决办法、期望结果、影响说明、类别、标签、发生频率与公开证据摘要；公开证据摘要只展示聚合计数，不展示证据正文、来源、身份或邮箱。公开页面不展示你的账号邮箱、联系方式或工作区私密信息。
            </>,
            <>
              <strong>通知与邮件记录：</strong>
              发给你的站内通知内容，以及业务事务内生成的邮件发送记录（收件邮箱快照、主题、正文、状态、尝试次数与发送时间）。通知邮件不包含他人邮箱、试用反馈正文或登录令牌。
            </>,
            <>
              <strong>技术与防滥用信息：</strong>
              按账号计数的限流记录、幂等键哈希与过期时间等。
            </>,
            <>
              <strong>我们不会收集：</strong>
              密码、支付卡信息（本服务当前无支付功能）、精确地理位置、通讯录；不接入广告像素或第三方统计；不会把私有内容发送给第三方
              AI 模型。
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection id="purpose" title="三、处理目的与依据">
        <LegalList
          items={[
            "提供、维护并安全运行本服务：账号登录、工作区协作、需求与证据管理、Brief 与承接、交付与反馈、通知与邮件；",
            "防止滥用与保障安全：限流、幂等、审计与故障排查；",
            "在你明确同意下公开展示内容（可随时撤回）；",
            "履行法律义务并响应依法提出的请求。",
          ]}
        />
        <p>本服务不进行用户画像、自动化决策或个性化广告推荐。</p>
      </LegalSection>

      <LegalSection id="public" title="四、公开内容与你的选择">
        <LegalList
          items={[
            "需求默认私有，仅你本人或所属工作区成员可见，且不会被搜索引擎收录。",
            "只有你勾选公开授权后，需求才进入公开列表并允许搜索引擎收录。公开后任何人可查看、链接与引用；你仍可随时改回私有或归档（公开链接立即失效），但已被第三方缓存或另行保存的内容无法保证撤回。",
            "请不要在公开内容中粘贴真实客户姓名、邮箱、电话、内部数据或未脱敏样本。",
          ]}
        />
      </LegalSection>

      <LegalSection id="third-parties" title="五、第三方处理与共享">
        <LegalList
          items={[
            <>
              <strong>邮件发送：</strong>
              部署方配置的邮件服务（如 Resend 或自建
              SMTP）用于发送登录魔法链接、工作区邀请与通知邮件；仅传递必要信息（收件邮箱、主题、正文）。具体服务商取决于本服务的部署配置。
            </>,
            <>
              <strong>数据库与托管：</strong>
              由运营方（或自部署方）自行选择并管理。
            </>,
            <>
              <strong>数据存储与跨境：</strong>
              数据存储于本服务部署所在服务器，具体地点由运营方或部署方决定；若部署或使用境外服务涉及向境外提供个人信息，部署方应依法履行告知、同意或其他法定义务。
            </>,
            "我们不会出售你的个人信息，不会向广告商共享；除你授权、依法履行义务或为保护用户与公众安全所必需外，不向第三方提供你的个人信息。",
            "开源代码遵循 Apache-2.0 许可，但代码许可不涉及用户数据。",
          ]}
        />
      </LegalSection>

      <LegalSection id="cookies" title="六、Cookie 与本地存储">
        <p>
          本服务仅使用维持登录状态所必需的第一方会话
          Cookie（HttpOnly、SameSite），不使用广告、追踪或跨站画像
          Cookie，也不会在你的浏览器中写入不必要的本地存储。
        </p>
        <p>
          会话最长 7
          天（活跃使用会续期）；退出登录、会话过期或注销账号后会话失效。
        </p>
      </LegalSection>

      <LegalSection id="retention" title="七、保留期限">
        <p>
          我们只在实现下述目的所需期间内保留信息，到期后由清理任务删除或匿名化：
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-sm leading-6">
            <thead>
              <tr className="border-b border-line text-left text-ink">
                <th className="py-2 pr-4 font-semibold">数据类别</th>
                <th className="py-2 pr-4 font-semibold">保留期限</th>
                <th className="py-2 font-semibold">到期处理</th>
              </tr>
            </thead>
            <tbody className="[&_td]:border-b [&_td]:border-line [&_td]:py-2.5 [&_td]:pr-4 [&_td]:align-top">
              <tr>
                <td>账号与个人资料</td>
                <td>账号存续期间</td>
                <td>注销时即时匿名化并删除登录凭据</td>
              </tr>
              <tr>
                <td>登录会话</td>
                <td>最长 7 天</td>
                <td>过期失效；注销时立即删除</td>
              </tr>
              <tr>
                <td>站内通知</td>
                <td>{RETENTION_DAYS.notifications} 天</td>
                <td>清理任务删除</td>
              </tr>
              <tr>
                <td>通知邮件队列记录</td>
                <td>{RETENTION_DAYS.emailOutbox} 天</td>
                <td>仅清理成功或最终失败的记录；待发送记录保留</td>
              </tr>
              <tr>
                <td>幂等键</td>
                <td>{RETENTION_DAYS.idempotencyKeys} 天</td>
                <td>清理任务删除</td>
              </tr>
              <tr>
                <td>限流计数</td>
                <td>{RETENTION_DAYS.rateLimitCounters} 天</td>
                <td>清理任务删除</td>
              </tr>
              <tr>
                <td>审计日志</td>
                <td>{RETENTION_DAYS.auditLogs} 天（2 年）</td>
                <td>清理任务删除</td>
              </tr>
              <tr>
                <td>备份</td>
                <td>
                  由部署方按运维策略配置（运维手册建议至少保留 14 天用于容灾）
                </td>
                <td>随备份轮换过期</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          你提交的业务内容（需求、证据、Brief、申请、进度、交付、反馈等）在账号存续期间或直至你归档、撤回；注销后的处理见第八节。法律要求更长保留或存在争议、安全事件时，相关记录可在必要范围内延长保留。删除或匿名化后的数据不会进入新备份，旧备份随轮换过期。
        </p>
      </LegalSection>

      <LegalSection id="rights" title="八、你的权利与操作方式">
        <LegalList
          items={[
            <>
              <strong>访问与更正：</strong>
              登录后可在页面查看并修改你的资料与内容。
            </>,
            <>
              <strong>导出数据：</strong>
              登录后访问{" "}
              <Link className={linkClassName} href="/account">
                账号与数据
              </Link>
              （/account）点击“导出我的数据”，或调用{" "}
              <code className="rounded bg-paper px-1 py-0.5 text-xs">
                GET /api/v1/account/export
              </code>
              ，即可下载 JSON
              文件。导出范围包括：账号资料、工作区关系（不含其他成员个人信息）、你拥有的需求、你提交的证据与机会评估、你创建的
              Brief 与版本、你提交的承接申请、你作为 Builder
              的项目、进度更新与交付、你作为需求经理给出的审核说明、你的试用反馈、你作为测试者的授权、发给你的站内通知与通知邮件记录，以及你作为操作者的审计事件摘要。不包含他人个人信息、他人提交的内容、登录凭据、会话、令牌、限流计数或幂等键哈希。
            </>,
            <>
              <strong>撤回同意：</strong>
              将公开需求改回私有或归档即可撤回公开同意；撤回不影响此前基于同意已进行的处理。
            </>,
            <>
              <strong>注销账号：</strong>
              登录后访问{" "}
              <Link className={linkClassName} href="/account">
                账号与数据
              </Link>
              ，输入当前邮箱确认后即时生效。我们会删除你的登录身份（Auth.js
              账号、会话与待使用验证令牌），并匿名化账号：邮箱替换为不可识别占位地址、显示名改为“已注销用户”、清空头像与简介、移除审核员标记；同时删除你的工作区成员关系、站内通知、通知邮件记录与幂等键，并撤销你发出但尚未被接受的工作区邀请。
            </>,
            <>
              <strong>无法立即注销的情形：</strong>
              若你仍是包含其他成员的工作区的所有者，系统会阻止注销并提示你先后转让所有权或移除其他成员；仅你一名成员的工作区不会阻止注销。
            </>,
            <>
              <strong>注销后的内容：</strong>
              为维持已被他人承接、交付或反馈的记录完整性，你已创建的业务内容会保留并归属匿名化账号，不再与你的身份关联；公开内容可能继续以匿名方式公开显示。如你不希望内容继续公开，请在注销前自行转为私有或归档。
            </>,
            "注销后，原邮箱可以重新登录并注册一个全新账号，但不会恢复旧账号的任何数据。",
            <>
              <strong>咨询与投诉：</strong>
              如无法自助操作或需要行使其他权利，请发送邮件至{" "}
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
                {LEGAL_CONTACT_EMAIL}
              </a>
              ，我们会在合理期限内（通常不超过 15
              个工作日）回复。为保护账号安全，我们可能先核验你的身份。
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection id="minors" title="九、未成年人保护">
        <p>
          本服务面向具备完全民事行为能力的成年人及组织，不主动面向未满 14
          周岁的儿童。如我们发现在未取得监护人同意的情况下收集了儿童个人信息，会尽快删除。
        </p>
      </LegalSection>

      <LegalSection id="security" title="十、安全">
        <LegalList
          items={[
            "登录仅使用一次性魔法链接，不存储密码；所有授权在服务端校验，公开与私有数据分离；",
            "关键操作写入审计日志；错误日志与邮件错误信息脱敏；",
            "限流与幂等保护降低滥用与重复提交风险；部署方可按运维手册启用 HTTPS 与备份。",
            "请妥善保管你的邮箱与登录链接。互联网没有绝对安全，如发现安全问题请及时联系我们。",
          ]}
        />
      </LegalSection>

      <LegalSection id="updates" title="十一、本政策更新">
        <p>
          政策更新后会在本页发布，并更新版本号与生效日期；重大变更会在页面醒目位置提示。如变更后你继续使用本服务，视为接受更新后的政策；如不同意，请停止使用并注销账号。
        </p>
      </LegalSection>

      <LegalSection id="contact" title="十二、联系我们">
        <p>
          运营方：{LEGAL_OPERATOR_NAME}（{LEGAL_OPERATOR_ROLE}）。联系邮箱：
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>
          。与本政策相关的其他规则见{" "}
          <Link className={linkClassName} href={termsDoc.path}>
            《{termsDoc.title}》
          </Link>{" "}
          与{" "}
          <Link className={linkClassName} href={guidelinesDoc.path}>
            《{guidelinesDoc.title}》
          </Link>
          。
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
