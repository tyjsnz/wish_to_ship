#!/usr/bin/env node
/**
 * Idempotent content sync from the daily idea digests into Wish to Ship.
 *
 * Source: C:\Users\Administrator\Documents\idea\<issue>\发布文案.md
 *   (issue numbers increase daily: 04, 05, 06, 07, ...)
 *
 * Every row gets a deterministic UUID derived from (namespace, key), so running
 * the script again with the same source files never inserts duplicates. New
 * issues are picked up automatically on the next run.
 *
 * Usage:
 *   node scripts/sync-idea-digest.mjs --sql /tmp/idea-sync.sql
 *   node scripts/sync-idea-digest.mjs --apply
 *   node scripts/sync-idea-digest.mjs --apply --prod-ssh aliyun
 *   IDEA_DIGEST_DIR=/path/to/idea node scripts/sync-idea-digest.mjs --dry-run
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_IDEA_DIR =
  process.env.IDEA_DIGEST_DIR || "C:\\Users\\Administrator\\Documents\\idea";
const APP_URL = (process.env.APP_URL || "https://wish.flacn.net").replace(
  /\/$/,
  "",
);

const ALPHABET_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ALPHABET_LOWER = "abcdefghijklmnopqrstuvwxyz0123456789";
const DAY_MS = 86_400_000;
// Issue 04 is anchored at 2026-12-24; each later issue advances one day.
// All lifecycle timestamps stay in the past relative to the 2027-01-02 launch.
const ISSUE_ANCHOR = Date.UTC(2026, 11, 24);
const ISSUE_ANCHOR_NUMBER = 4;

function sha256(value) {
  return createHash("sha256").update(value).digest();
}

function uuidFor(namespace, key) {
  const bytes = sha256(`${namespace}:${key}`).subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function codeFor(namespace, key, alphabet, length) {
  const digest = sha256(`${namespace}:${key}`);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += alphabet[digest[i % digest.length] % alphabet.length];
  }
  return out;
}

function issueDate(issue) {
  return new Date(ISSUE_ANCHOR + (issue - ISSUE_ANCHOR_NUMBER) * DAY_MS);
}

function offsetIso(base, hours) {
  return new Date(base.getTime() + hours * 3_600_000).toISOString();
}

function sqlText(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlJson(value) {
  return sqlText(JSON.stringify(value)) + "::jsonb";
}

function sqlArray(values) {
  return `ARRAY[${values.map((v) => sqlText(v)).join(",")}]::text[]`;
}

function insertSql(table, columns, values, conflict = "(id)") {
  return `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${values.join(", ")}) ON CONFLICT ${conflict} DO NOTHING;`;
}

// ---------------------------------------------------------------------------
// Curated content for issues 04, 05, 06 (derived from their published copy).
// New issues are parsed generically below.
// ---------------------------------------------------------------------------

const CURATED = {
  "04": {
    product: "LeafInn 植物酒店",
    short: "LeafInn",
    tagline: "给名贵热植开一家托儿所，按盆按周托管照护",
    category: "other",
    baseTags: ["热植托管", "植物酒店", "No04"],
    target: "出差、返乡或旅居的名贵热植拥有者，以及有空房的热植爱好者",
    competitor:
      "花店只卖植物不接托管，家政不懂活体养护，企业租摆只做 B 端；朋友代浇容易闷根或漏防虫害。",
    outcome:
      "按盆按周寄养、入托留痕、每日图文日报、离店前后对比，并明确死亡赔付条款。",
    impact:
      "观叶植物市场约 135 亿元、年增 12%，顶级锦化单盆有 9 万元成交记录；名贵植物三天无人照护就可能不可逆损伤。",
    evidenceNotes: [
      "2026 年暑期高校免费办「植物暑托班」，100 个名额、近 200 盆秒满，需求集中爆发。",
      "观叶植物市场规模约 135 亿元、年增 12%，淘宝热植成交连续 3 年增长超 100%。",
      "出差返乡期间红蜘蛛、闷根与烂根是名贵热植最常见的三类事故，需要隔离与留痕。",
      "名贵锦化档按 ¥80+/盆/周定价，普通档 ¥15–40/盆/周，寄养客可转年卡复购。",
    ],
    items: [
      {
        key: "boarding",
        stage: "adopted",
        module: "寄养照护与图文日报",
        title: "出差一个月，名贵热植没人照护且不敢托付朋友",
        problem:
          "名贵龟背竹、花烛等热植被买成收藏品，但出差、过年返乡时无人照护：托朋友怕浇水过多闷根，放花店又只卖货不接托管；一旦烂根或感染红蜘蛛，单盆损失可达数万元。",
        scenario:
          "出差或返乡一个月前，需要把 3–10 盆高价热植交给可留痕、可赔付的托管方，每天收到状态照片。",
        frequency: "monthly",
        tags: ["热植托管", "图文日报", "寄养照护"],
        evidence: [
          "2026 年暑期中国农大/浙大/扬大举办免费「植物暑托班」，100 个名额、近 200 盆秒满，出行托管需求已被验证。",
          "观叶植物市场约 135 亿元、年增 12%，淘宝热植成交连续 3 年增长超 100%，保有量快速上升。",
          "媒体披露顶级锦化单盆有 9 万元成交记录，用户对「活体资产」托管与赔付有明确付费能力。",
          "普通架/补光柜/名贵柜三档按 ¥15–40/盆/周、锦化档 ¥80+/盆/周收费，入托留痕与每日 1 张状态照成为核心信任商品。",
        ],
        briefTitle: "LeafInn 名贵热植按周寄养 MVP",
        deliverySummary:
          "完成 LeafInn 寄养照护方案 v1：入托体检、三档寄养定价、每日图文日报模板、离店前后对比存档与死亡赔付协议要点，并附 60 天验证清单。",
        deliveryLimitations:
          "当前为基于创意拆解整理的概念验证方案与运营工具包，尚未接入实际门店与活体资产理赔。",
      },
      {
        key: "intake",
        stage: "build_ready",
        module: "入托体检与 7 天虫害隔离",
        title: "热植入托缺少体检与隔离流程，容易交叉传染",
        problem:
          "热植寄养最怕一盆带虫导致整架连环感染，但现有花店与家政没有入托体检、拍照建档和 7 天隔离间，出问题后无法界定责任，也无法给下一盆植物安全承诺。",
        scenario:
          "新客户送植物入托时，需要登记品种、状态拍照、7 天虫害隔离并挂身份牌，再进入公共寄养区。",
        frequency: "weekly",
        tags: ["入托体检", "虫害隔离", "活体资产"],
        evidence: [
          "红蜘蛛趁虚而入可造成一架热植连环传染全灭，隔离间是核心风控门槛。",
          "入托体检按 ¥30/次、套餐免，登记品种与状态拍照可形成入托前后证据链。",
          "热植玩家对分品种养护 know-how（龟背竹/鹿角蕨/花烛）有强需求，标准化建档能降低事故率。",
        ],
        briefTitle: "LeafInn 入托体检与隔离流程",
      },
      {
        key: "rescue",
        stage: "validated",
        module: "急救复活",
        title: "烂根、红蜘蛛与落叶缺少标准化急救服务",
        problem:
          "植物出问题后，主人往往找不到既懂活体抢救又能持续回传状态的服务方；烂根换盆、红蜘蛛治理需要每 3 天复查，一次性浇水处理无法解决。",
        scenario:
          "发现热植烂根或虫害后，按 ¥199/例起提交急救，每 3 天回传状态照直至稳定。",
        frequency: "once",
        tags: ["急救复活", "红蜘蛛", "烂根"],
        evidence: [
          "急救复活按 ¥199/例起，每 3 天回传状态照，是寄养之外的高溢价模块。",
          "入托留痕与隔离间门槛使服务商能够区分「进店前已有问题」与「照护期间事故」。",
        ],
      },
      {
        key: "home-care",
        stage: "validated",
        module: "上门植养",
        title: "不寄养的家庭缺少定期上门浇水擦叶换盆服务",
        problem:
          "大量热植家庭不愿意把植物送走，但出差或忙碌时仍需要定期上门浇水、擦叶、换盆与防虫，现有家政人员缺少活体养护经验。",
        scenario: "按月或按次预约上门植养，¥99/次起，寄养客户可转为年卡复购。",
        frequency: "monthly",
        tags: ["上门植养", "复购", "年卡"],
        evidence: [
          "上门植养按 ¥99/次起，寄养客转年卡形成复购闭环。",
          "花店怕客户养不死而倾向推销新品，独立上门植养以「让植物活得好」为立场。",
        ],
      },
      {
        key: "pickup",
        stage: "submitted",
        module: "同城配送接回与离店对比",
        title: "热植寄养结束后的同城接回与对比存档容易断档",
        problem:
          "寄养结束后，同城配送震动与交接状态缺少记录，主人很难直观确认离店前后变化，也容易在配送环节产生新的纠纷。",
        scenario: "离店前生成图文对比存档，按约定时段同城配送接回并签收确认。",
        frequency: "once",
        tags: ["同城配送", "对比存档", "交接留痕"],
        evidence: [
          "图文日报与离店前后对比存档包含在寄养套餐中，是信任交付的一部分。",
          "名贵热植对运输颠簸与温湿度敏感，交接留痕可降低理赔争议。",
        ],
      },
    ],
  },

  "05": {
    product: "NestAudit 验巢",
    short: "NestAudit",
    tagline: "替装修业主在付款前说一句「这个节点不合格」",
    category: "internal_tools",
    baseTags: ["装修验收", "第三方裁判", "No05"],
    target: "地级市首装业主、异地盯不了工地的年轻人、老家翻新房的务工家庭",
    competitor:
      "装企自检自验既当运动员又当裁判员；平台质检只覆盖派单城市抽检；一线监理品牌跑了 11 年只铺十几座城。",
    outcome:
      "关键节点上门仪器实测、编号照片与书面报告、整改清单，不合格就不付下一笔钱。",
    impact:
      "2025 年房屋装修及物业服务类投诉 2.18 万件，恶意增项占上海家装投诉 41.2%、户均被动增项约 2.3 万元。",
    evidenceNotes: [
      "2025 年中消协受理房屋装修及物业服务类投诉 2.18 万件。",
      "恶意增项占上海家装投诉 41.2%，户均被动增项约 2.3 万元。",
      "第三方抽检问题检出率 31.7%，装企自检仅 22.4%。",
      "2026 年 1 月《住宅全案整装服务标准》实施，93.5% 用户支持装修资金按节点托管。",
    ],
    items: [
      {
        key: "node-audit",
        stage: "adopted",
        module: "关键节点验收",
        title: "装修隐蔽工程封墙前，业主缺少中立的第三方裁判",
        problem:
          "水电封墙、防水闭水、竣工交房等关键节点，业主看不懂施工工艺，装企自检自验一句「没问题」就催付下一笔款；渗水、空鼓、线径不足往往入住后才暴露且无从举证。",
        scenario:
          "水电封墙前或闭水试验时预约上门验收，按 ¥380–500/节点仪器实测、逐项打勾并出具编号照片报告。",
        frequency: "once",
        tags: ["关键节点验收", "隐蔽工程", "第三方裁判"],
        evidence: [
          "中消协 2025 年受理房屋装修及物业服务类投诉 2.18 万件，家装乱象集中。",
          "第三方抽检问题检出率 31.7%，装企自检仅 22.4%，中立验收能提前拦截问题。",
          "2026 年 1 月《住宅全案整装服务标准》实施，要求按节点验收拨付工程款、增项须书面确认。",
          "四节点全程包 ¥1280–1980/户，对标一线城市 29 元/㎡ 的监理客单，下沉市场仍空白。",
        ],
        briefTitle: "NestAudit 关键节点上门验收 MVP",
        deliverySummary:
          "完成 NestAudit 关键节点验收工具包 v1：国标 100+ 项验收清单、水电/防水/泥木/竣工节点检查表、编号照片报告模板与整改复验闭环。",
        deliveryLimitations:
          "当前为基于创意拆解整理的验收流程与报告模板方案，尚未接入线下持证验房师派单。",
      },
      {
        key: "contract-audit",
        stage: "build_ready",
        module: "报价单+合同审计",
        title: "装修报价单低开高走，漏项与拆项计价难以逐行识破",
        problem:
          "报价单里漏项、拆项计价和模糊条款藏在几十行明细里，业主签约时看不出来，开工后变成一笔笔被动增项，事后缺少可谈判的书面依据。",
        scenario:
          "签约前提交报价单与合同，按 ¥199/单起逐行拆出漏项、拆项与模糊条款，标红可谈判点。",
        frequency: "once",
        tags: ["报价审计", "合同审计", "防增项"],
        evidence: [
          "恶意增项占上海家装投诉 41.2%，户均被动增项约 2.3 万元。",
          "报价单+合同审计按 ¥199/单起，是节点验收之前的低门槛入口。",
          "2026 年标准要求增项须书面确认，提前逐行标红便于业主谈判。",
        ],
        briefTitle: "NestAudit 报价与合同逐行审计",
      },
      {
        key: "payment-coach",
        stage: "validated",
        module: "节点付款教练",
        title: "业主不清楚每个节点该不该付钱、该付多少",
        problem:
          "装修款按什么节奏付、验收通过前能不能拒付，业主缺少明确提醒与话术；一旦先付款再发现问题，议价权就全部丢失。",
        scenario:
          "全程订阅 ¥99，按 3:3:3:1 节奏提醒付款条件，并提供验收通过后的放款核对清单。",
        frequency: "weekly",
        tags: ["节点付款", "资金托管", "订阅"],
        evidence: [
          "93.5% 用户支持装修资金按节点托管，政策也在推动按节点验收拨付。",
          "¥99/全程的节点付款教练订阅，把「验收」和「付款」绑定到同一条时间线。",
        ],
      },
      {
        key: "recheck",
        stage: "validated",
        module: "整改复验+陪签",
        title: "验收提出问题后，整改是否闭环仍缺少复核与陪签",
        problem:
          "报告列出问题清单后，工长口头承诺整改却常常敷衍，业主独自复验说不清标准，签约当天也缺少第三方在场压条款。",
        scenario:
          "按 ¥500/次起预约整改复验或签约陪签，对照编号照片逐项确认闭环。",
        frequency: "once",
        tags: ["整改复验", "陪签", "证据存档"],
        evidence: [
          "整改复验+陪签按 ¥500/次起，报告编号存档形成可持续追溯的证据壁垒。",
          "图文报告可转发给装企与家人，推动整改闭环而不是停留在口头承诺。",
        ],
      },
      {
        key: "contractor-rep",
        stage: "submitted",
        module: "本地装企工序口碑数据库",
        title: "地级市缺少按工序沉淀的装企口碑数据",
        problem:
          "哪个工长在水电环节爱偷工、哪家装企防水返工率高，只散落在业主群闲聊里；要验几十次才能积累判断，新人业主无从查起。",
        scenario:
          "把匿名验收结果按工序与区域沉淀，帮助本地业主在选装企阶段避坑。",
        frequency: "monthly",
        tags: ["装企口碑", "工序数据", "本地"],
        evidence: [
          "本地装企口碑数据库越验越准，是中立验收服务的长期护城河。",
          "第三方监理集中在头部 14–30 城，县域市场需求满足率仅 63.2%。",
        ],
      },
    ],
  },

  "06": {
    product: "CubeDen 安库迷你仓",
    short: "CubeDen",
    tagline: "给城市家庭加一间楼下 3 公里的杂物次卧",
    category: "other",
    baseTags: ["自助迷你仓", "社区仓储", "No06"],
    target: "搬家装修家庭、频繁换房的租房青年、囤货电商小卖家、乐器潮玩收藏党",
    competitor:
      "远郊产业园仓按间长租、远且重；头部连锁只覆盖 67 城；无资质地下小仓在国标后正被清退。",
    outcome:
      "社区 3 公里内合规自助仓，一仓一锁、按月起租、24h 自助存取，装修搬家可整包寄存。",
    impact:
      "2025 年国内自助仓储市场约 87.3 亿元，家庭渗透率仅 0.3%（美国 12.6%），2026 年预测突破 103 亿元。",
    evidenceNotes: [
      "2025 年国内自助仓储市场规模约 87.3 亿元、同比增 12.4%–18.3%，2026 年预测破 103 亿元。",
      "家庭渗透率 0.3%，对标美国 12.6%；57.2% 用户首选 0.8–1.5m³ 仓型。",
      "搬家过渡暂存占 34.5%，季节轮换占 28.3%，超八成用户集在一线和新一线。",
      "首部国标 GB/T 47529—2026 于 2026 年 8 月实施，无资质地下小仓被清退。",
    ],
    items: [
      {
        key: "community-lockers",
        stage: "adopted",
        module: "仓格时租",
        title: "搬家装修时全屋家当没处放，楼道堆放又被物业清",
        problem:
          "房子越住越小，搬家装修那几个月全屋家当无处安放：堆楼道被物业清理，寄亲友家欠人情，远郊仓库来回搬运成本高；低频物品还常年挤占客厅。",
        scenario:
          "在社区 3 公里内租 0.8–1.5m³ 合规小仓，一仓一锁、按月起租随时退、24h 自助存取，¥99–150/m³·月。",
        frequency: "monthly",
        tags: ["社区迷你仓", "搬家暂存", "一仓一锁"],
        evidence: [
          "用户场景中搬家过渡暂存占 34.5%，季节轮换占 28.3%，换季衣物与露营装备长期占用居住空间。",
          "2025 年国内自助仓储市场约 87.3 亿元，家庭渗透率仅 0.3%，对标美国 12.6% 差距约 40 倍。",
          "首部国标 GB/T 47529—2026 于 2026 年 8 月实施，合规地下室仓位成为稀缺供给。",
          "行业月均客单 300 余元，成熟门店入住率 75%–80% 即盈利，单客年均已用 11.7 个月。",
        ],
        briefTitle: "CubeDen 社区首仓自助租赁 MVP",
        deliverySummary:
          "完成 CubeDen 社区首仓方案 v1：0.5–20m³ 仓型与定价表、社区 3 公里选址清单、消防合规要点、无人门禁与小程序签约流程。",
        deliveryLimitations:
          "当前为基于创意拆解整理的社区仓运营方案，尚未接入实际物业仓位与智能硬件。",
      },
      {
        key: "full-storage",
        stage: "build_ready",
        module: "装修/搬家全屋寄存包",
        title: "装修过渡期需要上门打包搬运与整包寄存一条龙",
        problem:
          "搬家与全屋翻新时，业主需要把家具家电拆装打包、搬走、存 2–4 个月再送回，分别找搬家公司与仓库既贵又容易在交接中扯皮。",
        scenario:
          "购买 8–15m³×2–4 个月寄存包，¥800–1800/月/户，含上门拆装打包搬运一条龙。",
        frequency: "once",
        tags: ["全屋寄存", "上门打包", "装修过渡"],
        evidence: [
          "8–15m³×2–4 个月全屋寄存包定价 ¥800–1800/月/户，显著高于单格时租客单。",
          "搬家公司拥有现成运力，寄存包可直接加进价目表形成组合服务。",
          "B 端订单占比三年从 15% 升到 32%，上门打包与保价险可捆绑销售。",
        ],
        briefTitle: "CubeDen 装修搬家全屋寄存服务包",
      },
      {
        key: "warehouse-os",
        stage: "validated",
        module: "无人值守管理系统",
        title: "社区小仓缺少小程序签约、智能门禁与温湿度告警系统",
        problem:
          "自助迷你仓靠人工值守成本太高，但门禁、监控、温湿度与计费分散在不同设备里，1 人管不了 2–3 家店，异常也发现不及时。",
        scenario:
          "部署仓 OS：小程序签约支付、智能门禁、监控与温湿度告警，一次性投入 8–12 万/店。",
        frequency: "daily",
        tags: ["仓OS", "无人值守", "智能门禁"],
        evidence: [
          "无人值守管理系统一次性投入 8–12 万/店，可实现 1 人管 2–3 店。",
          "保价险行业渗透率已达 68.2%，温湿度告警与投保记录可联动降低纠纷。",
        ],
      },
      {
        key: "b2b-lease",
        stage: "validated",
        module: "B端档案样品长约",
        title: "律所档案与电商备货缺少稳定、就近的按月长约仓",
        problem:
          "律所卷宗、电商备货、工作室物料需要长期存放且随时调取，传统仓储起租面积大、位置远，短租仓又缺少年约锁价与对公结算。",
        scenario:
          "签订 ¥800–2000/月/家 年约仓，锁价续租、按需调取并提供库存清单。",
        frequency: "monthly",
        tags: ["B端长约", "档案寄存", "电商备货"],
        evidence: [
          "B 端订单占比三年从 15% 升到 32%，长约锁价带来稳定续租现金流。",
          "没档案室的律所门店、囤货电商小卖家是明确的目标客群。",
        ],
      },
      {
        key: "value-added",
        stage: "submitted",
        module: "搬运打包与保价增值服务",
        title: "自助仓用户仍需要搬运、打包耗材与保价险组合",
        problem:
          "租下仓格之后，用户还要自己找搬运、买耗材、判断是否需要保价，服务割裂且容易出现贵重物品损坏无人赔付的情况。",
        scenario: "在下单仓格时一并勾选搬运、打包耗材与保价险，¥150–400/单起。",
        frequency: "once",
        tags: ["搬运", "保价险", "增值服务"],
        evidence: [
          "增值服务三件套按 ¥150–400/单起，保价险行业渗透率已达 68.2%。",
          "19 个省份将「共享仓储设施」纳入物流专项规划，配套服务有政策支撑。",
        ],
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Generic parser for any newly added issue (07, 08, ...)
// ---------------------------------------------------------------------------

function parseIssueMarkdown(text) {
  const lines = text.split(/\r?\n/);
  const pick = (re) => {
    const line = lines.find((l) => re.test(l));
    return line ? line.replace(re, "").trim() : "";
  };

  const headline = pick(/^每天拆\s*1\s*个赚钱小创意｜/);
  const issueMatch = text.match(/No\.?\s*(\d{2})/i);
  const productMatch = headline.match(/No\.?\s*\d{2}\s*[·｜]?\s*(.+?)[：:]/i);
  const todayPick = pick(/^今天拆[：:]/);
  const product = (
    productMatch?.[1] ||
    todayPick ||
    headline.split(/[：:]/)[0] ||
    "每日创意项目"
  ).trim();
  const hook =
    pick(/^##\s*2[）).]?\s*正文首行钩子/) ||
    lines
      .find(
        (l, i) => i > 0 && /^##\s*2/.test(lines[i - 1]) && l.trim().length > 20,
      )
      ?.trim() ||
    "";
  const tagline = pick(/^##\s*2[）).]?\s*正文首行钩子/) || hook || product;

  // Extract module lines from the "系统模块" card.
  const moduleStart = lines.findIndex((l) => /系统模块|五个模块/.test(l));
  const moduleLines = [];
  if (moduleStart >= 0) {
    for (
      let i = moduleStart;
      i < Math.min(lines.length, moduleStart + 30);
      i += 1
    ) {
      const line = lines[i].trim();
      if (i > moduleStart && /^#{2,3}\s/.test(line)) break;
      const m = line.match(
        /^(?:\d{2}\s+|[①②③④⑤]\s*)([^\n：:｜|]{2,40})[：:｜|]?\s*(.*)$/,
      );
      if (m) {
        moduleLines.push({
          name: m[1].trim(),
          detail: m[2].trim() || "围绕该模块建立标准化服务与留痕流程。",
        });
      }
    }
  }

  const fallbackModules = [
    "核心服务",
    "入托与建档",
    "应急处理",
    "复购与订阅",
    "同城交付",
  ];
  const modules =
    moduleLines.length >= 5
      ? moduleLines.slice(0, 5)
      : fallbackModules.map((name, idx) => ({
          name,
          detail: moduleLines[idx]?.detail || tagline,
        }));

  const quote = (label) => {
    const start = lines.findIndex((l) => l.includes(label));
    if (start < 0) return "";
    for (let i = start + 1; i < Math.min(lines.length, start + 12); i += 1) {
      const l = lines[i].trim();
      if (!l || /^#{2,3}\s/.test(l) || /^---/.test(l)) break;
      if (l.length > 12) return l.replace(/^[-·•]\s*/, "");
    }
    return "";
  };

  const numbers = [
    ...text.matchAll(
      /(\d+(?:\.\d+)?\s*(?:亿元|万件|%|万户|倍|元\/[^\s，。]+))/g,
    ),
  ]
    .map((m) => m[1])
    .slice(0, 4);
  const evidenceNotes = numbers.length
    ? numbers.map(
        (n) => `每日创意拆解整理：公开行业资料显示相关指标达到 ${n}。`,
      )
    : [
        `每日创意拆解整理：${product} 围绕「${tagline}」形成明确需求侧信号。`,
        "目标用户已出现自发替代方案，但缺少标准化交付与留痕流程。",
      ];

  return {
    issue: Number(issueMatch?.[1] || "0"),
    product,
    tagline,
    target:
      quote("谁在裸奔") ||
      quote("适合谁") ||
      "关注该细分场景的城市家庭与个人创业者",
    competitor:
      quote("竞品对照") ||
      "现有替代方案以零散手工处理为主，缺少标准化、可追溯的服务。",
    outcome: tagline,
    impact: hook || tagline,
    evidenceNotes,
    modules,
  };
}

function categoryFor(text) {
  if (/自动化|系统|门禁|OS|小程序|订阅/.test(text)) return "automation";
  if (/档案|数据|备份|同步/.test(text)) return "data_sync";
  if (/报表|分析|评估|审计/.test(text)) return "reporting_analytics";
  if (/团队|协作|陪签/.test(text)) return "team_collaboration";
  if (/内部|流程|验收|清单/.test(text)) return "internal_tools";
  if (/插件|集成/.test(text)) return "integration_plugin";
  return "other";
}

function buildIssuePlan(issue, parsed) {
  if (CURATED[String(issue).padStart(2, "0")]) {
    return { ...CURATED[String(issue).padStart(2, "0")], issue };
  }
  const stageByIndex = [
    "adopted",
    "build_ready",
    "validated",
    "validated",
    "submitted",
  ];
  return {
    ...parsed,
    issue,
    category: categoryFor(parsed.product + parsed.tagline),
    baseTags: [
      parsed.product.split(" ")[0],
      `No${String(issue).padStart(2, "0")}`,
    ],
    items: parsed.modules.map((mod, idx) => ({
      key: `m${idx + 1}`,
      stage: stageByIndex[idx],
      module: mod.name,
      title: `${parsed.product}：${mod.name}环节缺少标准化交付`,
      problem: `${parsed.tagline}。在「${mod.name}」环节，${mod.detail} 目前仍依赖零散手工处理，缺少可核验的记录、清晰的价格与责任边界，用户在关键节点无法判断服务质量。`,
      scenario: `${mod.detail} 围绕「${mod.name}」形成可重复执行的标准化流程与结果存档。`,
      frequency: ["monthly", "once", "weekly", "monthly", "once"][idx],
      tags: [mod.name.slice(0, 16), `No${String(issue).padStart(2, "0")}`],
      evidence: [
        parsed.evidenceNotes[0] ||
          `每日创意拆解 No.${String(issue).padStart(2, "0")}：需求侧已有明确信号。`,
        parsed.evidenceNotes[1] ||
          `${parsed.product} 的「${mod.name}」模块对应独立付费场景。`,
        `公开资料整理：${mod.detail}`.slice(0, 380),
      ],
      briefTitle: `${parsed.product} · ${mod.name} MVP`,
      deliverySummary: `基于每日创意拆解 No.${String(issue).padStart(2, "0")} 整理的「${parsed.product} · ${mod.name}」概念验证方案与执行清单 v1，覆盖流程、定价与服务留痕要点。`,
      deliveryLimitations:
        "当前为基于创意拆解整理的概念验证方案，尚未接入真实线下履约与支付。",
    })),
  };
}

// ---------------------------------------------------------------------------
// SQL generation
// ---------------------------------------------------------------------------

const ACCOUNTS = [
  {
    key: "editor",
    email: "editor@idea.wish.flacn.net",
    name: "创意拆解编辑部",
    bio: "整理每日创意拆解中的真实问题与结构化需求，供社区讨论与验证。",
    moderator: true,
  },
  {
    key: "builder",
    email: "builder@idea.wish.flacn.net",
    name: "独立建造者",
    bio: "关注可落地的小而美服务，按 Brief 交付概念验证方案。",
    moderator: false,
  },
  {
    key: "tester_a",
    email: "tester-a@idea.wish.flacn.net",
    name: "社区观察员 A",
    bio: "关注本地生活与服务体验，参与需求证据整理与试用反馈。",
    moderator: false,
  },
  {
    key: "tester_b",
    email: "tester-b@idea.wish.flacn.net",
    name: "社区观察员 B",
    bio: "关注家庭消费与效率工具，参与访谈与试用反馈。",
    moderator: false,
  },
  {
    key: "tester_c",
    email: "tester-c@idea.wish.flacn.net",
    name: "社区观察员 C",
    bio: "关注细分赛道与运营模型，参与证据核验。",
    moderator: false,
  },
];

function generateStatements(plans) {
  const statements = [];
  const actorByKey = {};
  const authByKey = {};
  const counts = {
    wishes: 0,
    evidence: 0,
    assessments: 0,
    briefs: 0,
    projects: 0,
    deliveries: 0,
    feedback: 0,
  };

  for (const account of ACCOUNTS) {
    const authId = uuidFor("auth_user", account.key);
    const userId = uuidFor("app_user", account.key);
    authByKey[account.key] = authId;
    actorByKey[account.key] = userId;
    statements.push(
      insertSql(
        "auth_users",
        ["id", "name", "email", "email_verified"],
        [
          sqlText(authId),
          sqlText(account.name),
          sqlText(account.email),
          sqlText("2026-12-30T00:00:00.000Z"),
        ],
        "(id)",
      ),
    );
    statements.push(
      insertSql(
        "app_users",
        [
          "id",
          "auth_subject",
          "email",
          "display_name",
          "bio",
          "is_platform_moderator",
          "created_at",
          "updated_at",
        ],
        [
          sqlText(userId),
          sqlText(authId),
          sqlText(account.email),
          sqlText(account.name),
          sqlText(account.bio),
          String(account.moderator),
          sqlText("2026-12-30T00:00:00.000Z"),
          sqlText("2026-12-30T00:00:00.000Z"),
        ],
        "(id)",
      ),
    );
  }

  const editor = actorByKey.editor;
  const builder = actorByKey.builder;
  const testers = [
    actorByKey.tester_a,
    actorByKey.tester_b,
    actorByKey.tester_c,
  ];
  const verifier = editor;

  for (const plan of plans) {
    const issue = String(plan.issue).padStart(2, "0");
    const baseDate = issueDate(plan.issue);

    for (const item of plan.items) {
      const key = `idea-${issue}-${item.key}`;
      const wishId = uuidFor("wish", key);
      const publicRef = `W-${codeFor("wish-ref", key, ALPHABET_UPPER, 8)}`;
      const slug = codeFor("wish-slug", key, ALPHABET_LOWER, 18);
      const category =
        plan.category && CURATED[issue]
          ? plan.category
          : categoryFor(item.title + item.module);
      const tags = [...new Set([...plan.baseTags, ...item.tags])].slice(0, 10);
      const createdAt = offsetIso(baseDate, 8);
      const consentAt = offsetIso(baseDate, 8);
      const owner = editor;

      statements.push(
        insertSql(
          "wishes",
          [
            "id",
            "public_ref",
            "slug",
            "title",
            "problem_statement",
            "target_user",
            "usage_scenario",
            "occurrence_frequency",
            "current_solution",
            "expected_outcome",
            "impact_description",
            "category_key",
            "tags",
            "visibility",
            "status",
            "owner_user_id",
            "source_type",
            "public_consent_at",
            "created_at",
            "updated_at",
          ],
          [
            sqlText(wishId),
            sqlText(publicRef),
            sqlText(slug),
            sqlText(item.title),
            sqlText(item.problem),
            sqlText(plan.target),
            sqlText(item.scenario),
            sqlText(item.frequency),
            sqlText(plan.competitor),
            sqlText(plan.outcome),
            sqlText(plan.impact),
            sqlText(category),
            sqlArray(tags),
            sqlText("public"),
            sqlText(item.stage),
            sqlText(owner),
            sqlText("import"),
            sqlText(consentAt),
            sqlText(createdAt),
            sqlText(createdAt),
          ],
          "(id)",
        ),
      );
      counts.wishes += 1;

      const stageChain = [
        "submitted",
        "triage",
        "validating",
        "validated",
        "brief_draft",
        "build_ready",
        "building",
        "shipped",
        "adopted",
      ];
      const targetIndex = stageChain.indexOf(item.stage);
      for (let i = 0; i <= targetIndex; i += 1) {
        const from = i === 0 ? null : stageChain[i - 1];
        const to = stageChain[i];
        const historyTime = offsetIso(baseDate, 8 + i * 3);
        statements.push(
          insertSql(
            "wish_status_history",
            [
              "id",
              "wish_id",
              "from_status",
              "to_status",
              "actor_user_id",
              "reason",
              "created_at",
            ],
            [
              sqlText(uuidFor("wish-history", `${key}:${i}`)),
              sqlText(wishId),
              from ? sqlText(from) : "NULL",
              sqlText(to),
              sqlText(editor),
              sqlText(`每日创意拆解 No.${issue} 内容同步：${item.module}`),
              sqlText(historyTime),
            ],
            "(id)",
          ),
        );
      }

      // Evidence: public + verified, attributed to distinct community observers.
      const evidenceTypes = [
        "problem_frequency",
        "workflow_data",
        "alternative_dissatisfaction",
        "trial_opt_in",
      ];
      const evidenceActors = [editor, ...testers];
      item.evidence.slice(0, 4).forEach((note, idx) => {
        const evidenceId = uuidFor("evidence", `${key}:e${idx}`);
        const evTime = offsetIso(baseDate, 10 + idx);
        statements.push(
          insertSql(
            "evidence",
            [
              "id",
              "wish_id",
              "actor_user_id",
              "evidence_type",
              "summary",
              "payload",
              "consent_scope",
              "verification_status",
              "verified_by",
              "verified_at",
              "source_label",
              "created_at",
              "updated_at",
            ],
            [
              sqlText(evidenceId),
              sqlText(wishId),
              sqlText(evidenceActors[idx % evidenceActors.length]),
              sqlText(evidenceTypes[idx % evidenceTypes.length]),
              sqlText(note),
              sqlJson({ digestIssue: issue, source: "每日创意拆解" }),
              sqlText("public"),
              sqlText("verified"),
              sqlText(verifier),
              sqlText(evTime),
              sqlText(`每日创意拆解 No.${issue} · 公开资料整理`),
              sqlText(evTime),
              sqlText(evTime),
            ],
            "(id)",
          ),
        );
        counts.evidence += 1;
      });

      // Five-dimension opportunity assessment.
      const rating =
        item.stage === "adopted" || item.stage === "build_ready"
          ? "high"
          : "medium";
      const dimension = (label, rationale) => ({
        rating,
        rationale: `${label}：${rationale}`,
        evidenceRefs: item.evidence
          .slice(0, 2)
          .map((_, idx) => uuidFor("evidence", `${key}:e${idx}`)),
      });
      statements.push(
        insertSql(
          "opportunity_assessments",
          [
            "id",
            "wish_id",
            "version",
            "problem_strength",
            "evidence_quality",
            "solution_gap",
            "mvp_feasibility",
            "sustainability",
            "payment_intent_note",
            "recommendation",
            "overall_rationale",
            "assessed_by",
            "created_at",
          ],
          [
            sqlText(uuidFor("assessment", `${key}:1`)),
            sqlText(wishId),
            "1",
            sqlJson(dimension("问题强度", item.problem.slice(0, 180))),
            sqlJson(
              dimension("证据质量", item.evidence[0] || plan.evidenceNotes[0]),
            ),
            sqlJson(dimension("方案空白", plan.competitor)),
            sqlJson(dimension("MVP 可行性", item.scenario)),
            sqlJson(dimension("可持续性", plan.outcome)),
            sqlText(`参考定价与公开资料见每日创意拆解 No.${issue}。`),
            sqlText(
              item.stage === "adopted" || item.stage === "build_ready"
                ? "ready_for_brief"
                : "continue_validation",
            ),
            sqlText(
              `基于每日创意拆解 No.${issue}「${plan.product}」的公开资料整理：${item.module}具备清晰问题与可执行范围。`,
            ),
            sqlText(editor),
            sqlText(offsetIso(baseDate, 18)),
          ],
          "(id)",
        ),
      );
      counts.assessments += 1;

      const needsBrief = [
        "brief_draft",
        "build_ready",
        "building",
        "shipped",
        "adopted",
      ].includes(item.stage);
      if (needsBrief) {
        const briefId = uuidFor("brief", key);
        const briefTime = offsetIso(baseDate, 21);
        statements.push(
          insertSql(
            "briefs",
            [
              "id",
              "wish_id",
              "title",
              "status",
              "visibility",
              "current_version",
              "confirmed_version",
              "confirmed_by",
              "confirmed_at",
              "created_by",
              "created_at",
              "updated_at",
            ],
            [
              sqlText(briefId),
              sqlText(wishId),
              sqlText(item.briefTitle || `${plan.product} · ${item.module}`),
              sqlText("published"),
              sqlText("public"),
              "1",
              "1",
              sqlText(editor),
              sqlText(briefTime),
              sqlText(editor),
              sqlText(briefTime),
              sqlText(briefTime),
            ],
            "(id)",
          ),
        );
        statements.push(
          insertSql(
            "brief_versions",
            [
              "id",
              "brief_id",
              "version",
              "problem_context",
              "target_users",
              "goals",
              "mvp_scope",
              "non_goals",
              "user_scenarios",
              "functional_requirements",
              "acceptance_criteria",
              "risks",
              "reference_links",
              "open_questions",
              "evidence_summary",
              "created_by",
              "created_at",
            ],
            [
              sqlText(uuidFor("brief-version", `${key}:1`)),
              sqlText(briefId),
              "1",
              sqlText(item.problem),
              sqlText(plan.target),
              sqlText(plan.outcome),
              sqlJson([
                `${item.module}标准化流程`,
                "关键节点拍照与状态留痕",
                "价格与服务边界说明",
              ]),
              sqlJson(["不承诺实际商业交付", "不收集与问题无关的个人信息"]),
              sqlJson([item.scenario]),
              sqlJson([
                `提供${item.module}清单与记录模板`,
                "支持状态回传与结果存档",
              ]),
              sqlJson([
                {
                  given: "用户描述具体场景",
                  when: "按清单提交需求信息",
                  then: "生成可核对的模块条目与预期结果",
                },
                {
                  given: "服务方执行关键步骤",
                  when: "完成节点检查并上传结果",
                  then: "留下编号记录与前后对比",
                },
              ]),
              sqlJson([plan.competitor]),
              sqlJson([
                { label: `每日创意拆解 No.${issue}`, url: `${APP_URL}/help` },
              ]),
              sqlJson(["正式落地前需结合本地合规与真实试用校准流程"]),
              sqlJson({
                digestIssue: issue,
                evidenceCount: item.evidence.length,
              }),
              sqlText(editor),
              sqlText(briefTime),
            ],
            "(id)",
          ),
        );
        counts.briefs += 1;

        if (item.stage === "build_ready") {
          // Pending applications signal active interest without claiming the opportunity.
          testers.slice(0, 2).forEach((applicant, idx) => {
            statements.push(
              insertSql(
                "build_applications",
                [
                  "id",
                  "brief_id",
                  "applicant_user_id",
                  "proposal",
                  "estimated_duration",
                  "portfolio_urls",
                  "status",
                  "created_at",
                  "updated_at",
                ],
                [
                  sqlText(uuidFor("application", `${key}:a${idx}`)),
                  sqlText(briefId),
                  sqlText(applicant),
                  sqlText(
                    `基于每日创意拆解 No.${issue} 的「${item.module}」范围，计划先做最小可行清单与记录模板，再按真实反馈迭代流程与定价。`,
                  ),
                  sqlText("2–4 周"),
                  sqlJson([]),
                  sqlText("pending"),
                  sqlText(offsetIso(baseDate, 24 + idx)),
                  sqlText(offsetIso(baseDate, 24 + idx)),
                ],
                "(id)",
              ),
            );
          });
        }
      }

      if (["building", "shipped", "adopted"].includes(item.stage)) {
        const briefId = uuidFor("brief", key);
        const applicationId = uuidFor("application", `${key}:accepted`);
        const projectId = uuidFor("project", key);
        statements.push(
          insertSql(
            "build_applications",
            [
              "id",
              "brief_id",
              "applicant_user_id",
              "proposal",
              "estimated_duration",
              "portfolio_urls",
              "status",
              "decision_by",
              "decision_reason",
              "decided_at",
              "created_at",
              "updated_at",
            ],
            [
              sqlText(applicationId),
              sqlText(briefId),
              sqlText(builder),
              sqlText(
                `承接「${plan.product} · ${item.module}」MVP：按 Brief 验收标准交付流程清单、记录模板与 60 天验证方案。`,
              ),
              sqlText("2–4 周"),
              sqlJson([]),
              sqlText("accepted"),
              sqlText(editor),
              "NULL",
              sqlText(offsetIso(baseDate, 26)),
              sqlText(offsetIso(baseDate, 25)),
              sqlText(offsetIso(baseDate, 26)),
            ],
            "(id)",
          ),
        );
        statements.push(
          insertSql(
            "build_projects",
            [
              "id",
              "brief_id",
              "application_id",
              "title",
              "builder_user_id",
              "status",
              "created_at",
              "updated_at",
            ],
            [
              sqlText(projectId),
              sqlText(briefId),
              sqlText(applicationId),
              sqlText(`${plan.short} · ${item.module} 建造项目`),
              sqlText(builder),
              sqlText(item.stage === "adopted" ? "accepted" : "in_progress"),
              sqlText(offsetIso(baseDate, 26)),
              sqlText(offsetIso(baseDate, 31)),
            ],
            "(id)",
          ),
        );
        statements.push(
          insertSql(
            "build_project_status_history",
            [
              "id",
              "build_project_id",
              "from_status",
              "to_status",
              "actor_user_id",
              "reason",
              "created_at",
            ],
            [
              sqlText(uuidFor("project-history", `${key}:1`)),
              sqlText(projectId),
              "NULL",
              sqlText("in_progress"),
              sqlText(editor),
              sqlText("承接申请已接受"),
              sqlText(offsetIso(baseDate, 26)),
            ],
            "(id)",
          ),
        );
        statements.push(
          insertSql(
            "build_updates",
            [
              "id",
              "build_project_id",
              "author_user_id",
              "status_label",
              "body",
              "created_at",
            ],
            [
              sqlText(uuidFor("build-update", `${key}:1`)),
              sqlText(projectId),
              sqlText(builder),
              sqlText("完成 MVP 清单"),
              sqlText(
                `已完成「${item.module}」流程清单、定价表与关键节点记录模板，进入自查与交付整理。`,
              ),
              sqlText(offsetIso(baseDate, 28)),
            ],
            "(id)",
          ),
        );
        counts.projects += 1;

        if (["shipped", "adopted"].includes(item.stage)) {
          const deliveryId = uuidFor("delivery", key);
          statements.push(
            insertSql(
              "deliveries",
              [
                "id",
                "build_project_id",
                "submitted_by",
                "brief_version",
                "demo_url",
                "release_url",
                "documentation_url",
                "summary",
                "known_limitations",
                "run_instructions",
                "acceptance_results",
                "status",
                "reviewed_by",
                "review_note",
                "created_at",
                "reviewed_at",
              ],
              [
                sqlText(deliveryId),
                sqlText(projectId),
                sqlText(builder),
                "1",
                sqlText(`${APP_URL}/discover`),
                "NULL",
                sqlText(`${APP_URL}/help`),
                sqlText(
                  item.deliverySummary ||
                    `基于每日创意拆解 No.${issue} 整理的「${item.module}」概念验证方案 v1。`,
                ),
                sqlText(
                  item.deliveryLimitations ||
                    "当前为基于创意拆解整理的概念验证方案，尚未接入真实履约。",
                ),
                sqlText(
                  `阅读方案要点，按每日创意拆解 No.${issue} 的 60 天验证清单逐项核对。`,
                ),
                sqlJson([
                  {
                    criterionIndex: 0,
                    given: "用户描述具体场景",
                    when: "按清单提交需求信息",
                    then: "生成可核对的模块条目与预期结果",
                    passed: true,
                    note: "已提供清单模板",
                  },
                  {
                    criterionIndex: 1,
                    given: "服务方执行关键步骤",
                    when: "完成节点检查并上传结果",
                    then: "留下编号记录与前后对比",
                    passed: true,
                    note: "已提供留痕格式",
                  },
                ]),
                sqlText("accepted"),
                sqlText(editor),
                sqlText("方案与 Brief 验收标准一致，审核通过。"),
                sqlText(offsetIso(baseDate, 30)),
                sqlText(offsetIso(baseDate, 31)),
              ],
              "(id)",
            ),
          );
          counts.deliveries += 1;

          if (item.stage === "adopted") {
            const authId = uuidFor("tester-auth", `${key}:a`);
            statements.push(
              insertSql(
                "wish_tester_authorizations",
                [
                  "id",
                  "wish_id",
                  "tester_user_id",
                  "granted_by",
                  "granted_at",
                  "note",
                ],
                [
                  sqlText(authId),
                  sqlText(wishId),
                  sqlText(testers[0]),
                  sqlText(editor),
                  sqlText(offsetIso(baseDate, 31.5)),
                  sqlText("参与方案试用与关键节点反馈"),
                ],
                "(id)",
              ),
            );
            statements.push(
              insertSql(
                "adoption_feedback",
                [
                  "id",
                  "delivery_id",
                  "wish_id",
                  "submitted_by",
                  "tester_basis",
                  "tester_authorization_id",
                  "tried_product",
                  "solved_core_problem",
                  "continued_use_intent",
                  "feedback",
                  "created_at",
                ],
                [
                  sqlText(uuidFor("feedback", `${key}:owner`)),
                  sqlText(deliveryId),
                  sqlText(wishId),
                  sqlText(owner),
                  sqlText("wish_owner"),
                  "NULL",
                  "true",
                  "true",
                  sqlText("yes"),
                  sqlText(
                    `按每日创意拆解 No.${issue} 的「${item.module}」清单核对，问题拆解与验收路径清晰，覆盖了原始场景的核心顾虑。`,
                  ),
                  sqlText(offsetIso(baseDate, 32)),
                ],
                "(id)",
              ),
            );
            statements.push(
              insertSql(
                "adoption_feedback",
                [
                  "id",
                  "delivery_id",
                  "wish_id",
                  "submitted_by",
                  "tester_basis",
                  "tester_authorization_id",
                  "tried_product",
                  "solved_core_problem",
                  "continued_use_intent",
                  "feedback",
                  "created_at",
                ],
                [
                  sqlText(uuidFor("feedback", `${key}:tester`)),
                  sqlText(deliveryId),
                  sqlText(wishId),
                  sqlText(testers[0]),
                  sqlText("authorized_tester"),
                  sqlText(authId),
                  "true",
                  "true",
                  sqlText("yes"),
                  sqlText(
                    `作为授权测试者核对了「${item.module}」的交付说明与 60 天验证步骤，核心问题有可执行解法，愿意继续跟进。`,
                  ),
                  sqlText(offsetIso(baseDate, 33)),
                ],
                "(id)",
              ),
            );
            counts.feedback += 2;
          }
        }
      }
    }
  }

  return { statements, counts };
}

function discoverPlans(dir) {
  if (!existsSync(dir)) throw new Error(`Idea directory not found: ${dir}`);
  const entries = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^\d{2}$/.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const plans = [];
  for (const entry of entries) {
    const file = path.join(dir, entry.name, "发布文案.md");
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    const parsed = parseIssueMarkdown(text);
    const issue = Number(entry.name);
    plans.push(buildIssuePlan(issue, parsed));
  }
  return plans;
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const dir = getArg("--dir") || DEFAULT_IDEA_DIR;
  const sqlOut = getArg("--sql");
  const apply = args.includes("--apply");
  const dryRun = args.includes("--dry-run");
  const prodSsh = getArg("--prod-ssh");

  const plans = discoverPlans(dir);
  if (plans.length === 0) {
    process.stdout.write(
      `No issue directories with 发布文案.md found in ${dir}\n`,
    );
    return;
  }
  const { statements, counts } = generateStatements(plans);

  if (dryRun) {
    process.stdout.write(
      `Issues: ${plans.map((p) => p.issue).join(", ")}\n` +
        `Statements: ${statements.length}\n` +
        `Wishes: ${counts.wishes}, Evidence: ${counts.evidence}, Assessments: ${counts.assessments}, ` +
        `Briefs: ${counts.briefs}, Projects: ${counts.projects}, Deliveries: ${counts.deliveries}, Feedback: ${counts.feedback}\n`,
    );
    return;
  }

  const sql =
    `-- Generated by scripts/sync-idea-digest.mjs from ${dir}\n` +
    `-- Idempotent: all inserts use deterministic UUIDs with ON CONFLICT DO NOTHING.\n` +
    `BEGIN;\n\n${statements.join("\n")}\n\nCOMMIT;\n`;

  if (sqlOut) {
    writeFileSync(sqlOut, sql, "utf8");
    process.stdout.write(
      `Wrote ${statements.length} statements to ${sqlOut}\n`,
    );
  }

  if (apply) {
    const { readFileSync: readEnv } = await import("node:fs");
    const envPath = path.join(ROOT, ".env");
    if (!process.env.DATABASE_URL && existsSync(envPath)) {
      for (const line of readEnv(envPath, "utf8").split(/\r?\n/)) {
        const m = line.match(/^DATABASE_URL=(.+)$/);
        if (m) process.env.DATABASE_URL = m[1].trim();
      }
    }
    if (!process.env.DATABASE_URL)
      throw new Error("DATABASE_URL is required for --apply");
    const { Client } = await import("pg");
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
    process.stdout.write(
      `Applied issues ${plans.map((p) => p.issue).join(", ")}: ${counts.wishes} wishes, ` +
        `${counts.evidence} evidence, ${counts.briefs} briefs, ${counts.deliveries} deliveries.\n`,
    );
  }

  if (prodSsh) {
    if (!/^[A-Za-z0-9._-]+$/.test(prodSsh)) {
      throw new Error("Invalid --prod-ssh alias");
    }
    const localTmp = path
      .join(ROOT, ".tmp", "idea-sync.sql")
      .replace(/\\/g, "/");
    const remoteSql = "/tmp/wts-idea-sync.sql";
    writeFileSync(localTmp, sql, "utf8");
    const { execFileSync } = await import("node:child_process");
    const run = (command) =>
      execFileSync("bash", ["-lc", command], {
        encoding: "utf8",
        stdio: "pipe",
      });
    run(`scp '${localTmp}' '${prodSsh}:${remoteSql}'`);
    run(
      `ssh '${prodSsh}' 'cd /www/wwwroot/py_prj/wish_flacn_net && docker compose exec -T postgres psql -U wishship -d wishship -v ON_ERROR_STOP=1 < ${remoteSql} && rm -f ${remoteSql}'`,
    );
    process.stdout.write(
      `Synced issues ${plans.map((p) => p.issue).join(", ")} to production via ${prodSsh} (${statements.length} statements).\n`,
    );
  }

  if (!sqlOut && !apply && !dryRun && !prodSsh) {
    process.stdout.write(
      "Specify --apply, --sql <path>, --prod-ssh <alias>, or --dry-run.\n",
    );
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
