import type { TaskStatus } from "../../lib/api";

/** Empty circle for Todo, half for In progress, filled with a tick for Done. */
export function StatusIcon({ status, size = 20 }: { status: TaskStatus; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {status === "done" ? (
        <>
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="var(--bg)" strokeWidth="2.2" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
          {status === "in_progress" && <path d="M12 3a9 9 0 010 18z" fill="currentColor" />}
        </>
      )}
    </svg>
  );
}
