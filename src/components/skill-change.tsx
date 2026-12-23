/** Change in percentage points, with direction shown by sign and arrow as well as colour. */
export function SkillChange({ change }: { change: number | null }) {
  if (change === null) {
    return <span className="text-faint">–</span>;
  }
  if (change === 0) {
    return <span className="text-muted">0.0</span>;
  }
  const isUp = change > 0;
  return (
    <span className={`font-bold whitespace-nowrap ${isUp ? "text-success" : "text-danger"}`}>
      <span aria-hidden>{isUp ? "▲ " : "▼ "}</span>
      {`${isUp ? "+" : "−"}${Math.abs(change).toFixed(1)}`}
    </span>
  );
}
