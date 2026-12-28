import { formatShare } from "@/lib/format";
import type { ShareChange } from "@/lib/skill-trends";

function formatPoints(points: number): string {
  const sign = points === 0 ? "" : points > 0 ? "+" : "−";
  return `${sign}${Math.abs(points).toFixed(1)} pts`;
}

export function SkillChange({ change }: { change: ShareChange | null }) {
  if (change === null) {
    return <span className="text-faint">–</span>;
  }
  const { beforeShare, recentShare, points, isClear } = change;
  const shares = `${formatShare(beforeShare)} → ${formatShare(recentShare)}`;
  if (!isClear) {
    return (
      <span className="text-muted">
        <span className="block">No clear change</span>
        <span className="block text-xs">{`${shares}, ${formatPoints(points)}`}</span>
      </span>
    );
  }
  const isUp = points > 0;
  return (
    <span>
      <span className={`block font-bold whitespace-nowrap ${isUp ? "text-success" : "text-danger"}`}>
        <span aria-hidden>{isUp ? "▲ " : "▼ "}</span>
        {formatPoints(points)}
      </span>
      <span className="block text-xs text-muted">{shares}</span>
    </span>
  );
}
