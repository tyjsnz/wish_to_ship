// 2027-01-01 C-14 (ADR-0009 §1.1): single source of truth for legal document
// metadata and the operator identity displayed on the public legal pages.
// Changing the operator or contact details must be a deliberate, reviewed edit.

export const LEGAL_VERSION = "1.0";
export const LEGAL_EFFECTIVE_DATE = "2027-01-01";

export const LEGAL_OPERATOR_NAME = "tyjsnz";
export const LEGAL_OPERATOR_ROLE = "个人开发者";
export const LEGAL_CONTACT_EMAIL = "tyjsnz@gmail.com";
export const LEGAL_JURISDICTION =
  "中华人民共和国法律（不含中国香港、中国澳门和中国台湾地区法律）";

export const LEGAL_DOCUMENTS = {
  privacy: {
    key: "privacy",
    path: "/privacy",
    title: "隐私政策",
    version: LEGAL_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
  },
  terms: {
    key: "terms",
    path: "/terms",
    title: "服务条款",
    version: LEGAL_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
  },
  guidelines: {
    key: "guidelines",
    path: "/guidelines",
    title: "内容与社区规范",
    version: LEGAL_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
  },
} as const;

export type LegalDocumentKey = keyof typeof LEGAL_DOCUMENTS;
