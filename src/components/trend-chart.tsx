"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { TrendLine } from "@/components/trend-line";
import { formatFullMonth, formatShare, formatShownMonth } from "@/lib/format";
import type { MonthPoint } from "@/lib/skill-trends";

const ARROW_STEPS = new Map([["ArrowLeft", -1], ["ArrowRight", 1]]);

function niceCeiling(share: number): number {
  const steps = [0.02, 0.04, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];
  return steps.find((step) => step >= share) ?? 1;
}

function describeFigures(point: MonthPoint, label: string): string[] {
  if (point.postings === null) {
    return ["No data for this month"];
  }
  return [
    `${point.mentioned} ${point.mentioned === 1 ? "post mentions" : "posts mention"} ${label}`,
    `${formatShare(point.share)} of ${point.postings} ${point.postings === 1 ? "post" : "posts"}`,
  ];
}

export function TrendChart({ points, label }: { points: MonthPoint[]; label: string }) {
  const latestIndex = points.length - 1;
  const [chosenIndex, setChosenIndex] = useState(latestIndex);
  const plotRef = useRef<HTMLDivElement>(null);
  const indexBeforeTouch = useRef(latestIndex);

  const max = niceCeiling(Math.max(...points.map((point) => point.share ?? 0)));
  const hasNewSource = points.some((point, index) => index > 0 && point.startsNewLine && point.share !== null && points[index - 1].share !== null);
  const chosen = points[chosenIndex];
  const month = formatShownMonth(chosen, formatFullMonth);
  const [headline, detail] = describeFigures(chosen, label);
  const leftOf = (index: number) => `${(index / latestIndex) * 100}%`;
  const topOf = (share: number) => `${100 - (share / max) * 100}%`;

  const chooseIndex = (index: number) => setChosenIndex(Math.min(Math.max(index, 0), latestIndex));
  const chooseNearest = (event: PointerEvent) => {
    const plot = plotRef.current?.getBoundingClientRect();
    if (plot) {
      chooseIndex(Math.round(((event.clientX - plot.left) / plot.width) * latestIndex));
    }
  };
  const handlePointerDown = (event: PointerEvent) => {
    indexBeforeTouch.current = chosenIndex;
    chooseNearest(event);
  };
  const handlePointerLeave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") {
      setChosenIndex(latestIndex);
    }
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    const step = ARROW_STEPS.get(event.key);
    if (step !== undefined && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      chooseIndex(chosenIndex + step);
    }
  };

  return (
    <figure aria-label="Share of posts by month" className="mt-8 text-xs text-muted tabular-nums">
      <div className="mb-6 text-sm">
        <p>{month}</p>
        <p className="mt-1 font-bold whitespace-nowrap text-fg sm:text-lg">{headline}</p>
        <p className="min-h-5">{detail}</p>
      </div>
      <div className="grid grid-cols-[2.5rem_1fr]">
        <div className="flex h-56 flex-col justify-between sm:h-72">
          {[max, max / 2, 0].map((tick) => (
            <span key={tick} className="leading-none">{formatShare(tick)}</span>
          ))}
        </div>
        <div ref={plotRef} className="relative my-1.5 text-fg">
          <div aria-hidden className="absolute inset-0 flex flex-col justify-between">
            <span className="border-t border-line" />
            <span className="border-t border-line" />
            <span className="border-t-2 border-fg" />
          </div>
          <div className="absolute inset-0">
            <TrendLine points={points} max={max} strokeWidth={3} />
          </div>
          <div aria-hidden className="absolute inset-0">
            <span className="absolute inset-y-0 w-px -translate-x-1/2 bg-fg" style={{ left: leftOf(chosenIndex) }} />
            {points.map(
              (point, index) =>
                point.share !== null && (
                  <span
                    key={point.month}
                    className={`absolute -translate-1/2 bg-fg ${index === chosenIndex ? "size-3.5" : "size-2"}`}
                    style={{ left: leftOf(index), top: topOf(point.share) }}
                  />
                ),
            )}
          </div>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Month"
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={chosenIndex + 1}
            aria-valuetext={[month, headline, detail].filter(Boolean).join(", ")}
            className="absolute -inset-2 cursor-crosshair touch-pan-y touch-pinch-zoom"
            onPointerDown={handlePointerDown}
            onPointerMove={chooseNearest}
            onPointerCancel={() => setChosenIndex(indexBeforeTouch.current)}
            onPointerLeave={handlePointerLeave}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>
      <figcaption className="mt-2 flex justify-between pl-10">
        <span>{formatShownMonth(points[0])}</span>
        <span>{formatShownMonth(points[latestIndex])}</span>
      </figcaption>
      {hasNewSource && <p className="mt-3 pl-10">The line breaks where we started or stopped reading a place, so the shares on either side are not comparable.</p>}
    </figure>
  );
}
