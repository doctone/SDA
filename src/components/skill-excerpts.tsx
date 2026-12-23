import { HighlightedExcerpt } from "@/components/highlighted-excerpt";
import type { MentionClass } from "@/lib/extraction";
import { getSkillExcerpts } from "@/lib/thread-data";

const CLASS_LABELS: Record<MentionClass, { label: string; className: string }> = {
  requested: { label: "Required", className: "border-accent bg-accent text-fg" },
  preferred: { label: "Preferred", className: "border-gold text-gold" },
  stack: { label: "Stack", className: "border-line bg-raised text-muted" },
  header: { label: "Header", className: "border-line bg-raised text-muted" },
  unclassified: { label: "Other", className: "border-line bg-raised text-faint" },
};

export async function SkillExcerpts({ threadId, skillKey, className }: { threadId: number; skillKey: string; className?: string }) {
  const excerpts = await getSkillExcerpts(threadId, skillKey);
  return (
    <ul className={`space-y-2 ${className ?? ""}`}>
      {excerpts.map((excerpt, index) => {
        const classStyle = CLASS_LABELS[excerpt.mentionClass];
        return (
          <li key={`${excerpt.commentId}-${index}`} className="card-inset p-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className={`badge ${classStyle.className}`}>{classStyle.label}</span>
              <a
                href={`https://news.ycombinator.com/item?id=${excerpt.commentId}`}
                target="_blank"
                rel="noreferrer"
                className="link text-faint"
              >
                {excerpt.author ?? "unknown"} on HN ↗
              </a>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-fg">
              <HighlightedExcerpt text={excerpt.excerpt} skillKey={skillKey} />
            </p>
          </li>
        );
      })}
    </ul>
  );
}
