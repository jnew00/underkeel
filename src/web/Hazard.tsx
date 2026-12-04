/** A chart's rock-awash mark, used only for hazards: knocked-out venues, sales that run aground, flags. */
export function Hazard({ label }: { label?: string }) {
  return (
    <svg className="hz" viewBox="0 0 16 16" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.8 1.6" />
      <path d="M8 4.6v6.8M4.6 8h6.8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
