export function ChangeCoverageNote({ className }: { className: string }) {
  return (
    <p className={`text-sm text-muted ${className}`}>
      The change leaves out places we have not read for long enough to compare, so it covers fewer posts than the share.
    </p>
  );
}
