import type { BriefContentDto } from "@/modules/brief/dto";

// 2026-12-31 M4 (ADR-0006 §3): shared renderer for a published Brief (opportunity detail).

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-t border-line pt-5">
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      <div className="mt-2 text-[15px] leading-7 break-words text-ink/90">
        {children}
      </div>
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">（未填写）</p>;
  }
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, index) => (
        <li key={`${index}-${item.slice(0, 16)}`}>{item}</li>
      ))}
    </ul>
  );
}

export function BriefContentView({ content }: { content: BriefContentDto }) {
  return (
    <div className="space-y-5" data-testid="brief-content">
      <Section title="问题与背景">
        <p className="whitespace-pre-wrap">{content.problemContext}</p>
      </Section>
      <Section title="目标用户">
        <p className="whitespace-pre-wrap">{content.targetUsers}</p>
      </Section>
      <Section title="目标与成功定义">
        <p className="whitespace-pre-wrap">{content.goals}</p>
      </Section>
      <Section title="MVP 范围">
        <BulletList items={content.mvpScope} />
      </Section>
      <Section title="非目标">
        <BulletList items={content.nonGoals} />
      </Section>
      <Section title="用户场景">
        <BulletList items={content.userScenarios} />
      </Section>
      <Section title="功能需求">
        <BulletList items={content.functionalRequirements} />
      </Section>
      <Section title="验收标准（Given / When / Then）">
        {content.acceptanceCriteria.length === 0 ? (
          <p className="text-sm text-muted">（未填写）</p>
        ) : (
          <ol className="space-y-3">
            {content.acceptanceCriteria.map((item, index) => (
              <li
                key={`${index}-${item.given.slice(0, 12)}`}
                className="rounded-xl border border-line bg-paper/60 p-3 text-sm leading-6"
              >
                <span className="font-semibold">Given</span> {item.given}
                <br />
                <span className="font-semibold">When</span> {item.when}
                <br />
                <span className="font-semibold">Then</span> {item.then}
              </li>
            ))}
          </ol>
        )}
      </Section>
      <Section title="风险与开放问题">
        <BulletList items={content.risks} />
      </Section>
      <Section title="参考资料">
        {content.referenceLinks.length === 0 ? (
          <p className="text-sm text-muted">（未提供参考资料）</p>
        ) : (
          <ul className="list-disc space-y-1.5 pl-5">
            {content.referenceLinks.map((item, index) => (
              <li key={`${index}-${item.label.slice(0, 16)}`}>
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-semibold break-all text-green underline"
                  >
                    {item.label}
                  </a>
                ) : (
                  <span>{item.label}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="开放问题">
        {content.openQuestions.length === 0 ? (
          <p className="text-sm text-muted">（没有额外开放问题）</p>
        ) : (
          <BulletList items={content.openQuestions} />
        )}
      </Section>
    </div>
  );
}
