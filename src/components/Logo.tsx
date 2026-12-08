/**
 * Qorvii mark (from Qorvii-project-ui/logo.svg): a ring with a square at its
 * corner. The square's outline takes the background colour so it cuts into
 * the ring in both themes.
 */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <circle cx="29" cy="29" r="17" fill="none" stroke="var(--logo-ring)" strokeWidth="7" />
      <rect
        x="38"
        y="38"
        width="18"
        height="18"
        rx="4"
        fill="var(--logo-square)"
        stroke="var(--logo-cut, var(--side))"
        strokeWidth="4"
      />
    </svg>
  );
}
