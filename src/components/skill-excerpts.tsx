import { HighlightedExcerpt } from "@/components/highlighted-excerpt";
import type { MentionClass } from "@/lib/extraction";
import { getSkillExcerpts } from "@/lib/thread-data";

const CLASS_LABELS: Record<MentionClass, { label: string; className: string }> = {
  requested: { label: "Required", className: "bg-accent/20 text-orange-300" },
  preferred: { label: "Preferred", className: "bg-amber-400/15 text-amber-300" },
  stack: { label: "Stack", className: "bg-raised text-muted" },
  header: { label: "Header", className: "bg-raised text-muted" },
  unclassified: { label: "Other", className: "bg-raised text-faint" },
};

export async function SkillExcerpts({ threadId, skillKey, className }: { threadId: number; skillKey: string; className?: string }) {
  const excerpts = await getSkillExcerpts(threadId, skillKey);
  return (
    <ul className={`space-y-2 ${className ?? ""}`}>
      {excerpts.map((excerpt, index) => {
        const classStyle = CLASS_LABELS[excerpt.mentionClass];
        return (
          <li key={`${excerpt.commentId}-${index}`} className="rounded-lg border border-line bg-panel p-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className={`rounded px-1.5 py-0.5 font-mono font-medium ${classStyle.className}`}>{classStyle.label}</span>
              <a
                href={`https://news.ycombinator.com/item?id=${excerpt.commentId}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-faint hover:text-fg"
              >
                {excerpt.author ?? "unknown"} on HN ↗
              </a>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-fg/90">
              <HighlightedExcerpt text={excerpt.excerpt} skillKey={skillKey} />
            </p>
          </li>
        );
      })}
    </ul>
  );
}
