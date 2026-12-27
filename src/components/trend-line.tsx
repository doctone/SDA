import type { MonthPoint } from "@/lib/skill-trends";

/**
 * Share by month as a line that starts at zero and breaks at months without data or
 * where the mix of sources changes. It stretches to
 * fill its parent. Decorative: callers show the figures as text.
 */
export function TrendLine({ points, max, strokeWidth = 2 }: { points: MonthPoint[]; max: number; strokeWidth?: number }) {
  const step = 100 / (points.length - 1);
  const path = points
    .map((point, index) => {
      if (point.share === null) {
        return "";
      }
      const position = `${(index * step).toFixed(2)} ${(100 - (point.share / max) * 100).toFixed(2)}`;
      // The zero-length line gives a month with no neighbours a visible dot.
      const continuesLine = index > 0 && points[index - 1].share !== null && !point.startsNewLine;
      return continuesLine ? `L${position}` : `M${position}L${position}`;
    })
    .join("");
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="block size-full overflow-visible">
      <path d={path} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
