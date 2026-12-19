import { useRef, useState } from "react";
import { CalendarIcon, ClockIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDue, formatDueAt, fromIso, toIsoDate } from "@/lib/dates";

import { t } from "../../i18n";
/** A due date as `YYYY-MM-DD` (or ""), picked from a calendar popover. */
export function DatePicker({
  value,
  onChange,
  time,
  onTimeChange,
  placeholder = "No date",
  className,
  "aria-label": ariaLabel = "Due date",
  variant = "field",
}: {
  value: string;
  onChange: (v: string) => void;
  /** `HH:MM` or "". Give both `time` and `onTimeChange` to offer a time. */
  time?: string;
  onTimeChange?: (t: string) => void;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
  /** "field" looks like an input; "cell" is plain text for table rows. */
  variant?: "field" | "cell";
}) {
  const [open, setOpen] = useState(false);
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  const selected = value ? fromIso(value) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(
            "inline-flex items-center gap-2 text-left text-[13.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
            variant === "field"
              ? "h-[34px] rounded-lg border border-border bg-background px-2.5 hover:border-foreground/25"
              : "rounded-full px-2.5 py-0.5 text-[12.5px] border-0 outline-none focus-visible:ring-0 hover:bg-accent",
            !value && "text-muted-foreground",
            className,
          )}
        >
          {variant === "field" && (
            <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
          )}
          <span className="whitespace-nowrap">
            {value
              ? time
                ? formatDueAt(value, time)
                : formatDue(value)
              : placeholder}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(d) => pick(d ? toIsoDate(d) : "")}
        />
        {onTimeChange && <TimeRow time={time ?? ""} onChange={onTimeChange} />}
      </PopoverContent>
    </Popover>
  );
}

/** `HH:MM` from a 12-hour clock. */
function to24(hour: number, minute: number, pm: boolean) {
  const h = (hour % 12) + (pm ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

type Period = "AM" | "PM";
const pad2 = (n: number) => String(n).padStart(2, "0");

function parseTime(time: string): { h: string; m: string; p: Period } {
  if (!time) return { h: "", m: "", p: "AM" };
  const [h24, m] = time.split(":").map(Number);
  return { h: pad2(h24 % 12 || 12), m: pad2(m), p: h24 >= 12 ? "PM" : "AM" };
}

type SegmentProps = {
  value: string;
  placeholder: string;
  label: string;
  onKey: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onType: (v: string) => void;
  onFocusSeg: () => void;
  className?: string;
};

/** One text input of the time field. All editing goes through `onKey`. */
function Segment({
  value,
  placeholder,
  label,
  onKey,
  onType,
  onFocusSeg,
  className,
}: SegmentProps) {
  return (
    <input
      type="text"
      inputMode={placeholder === "AM" ? "text" : "numeric"}
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onType(e.target.value)}
      onFocus={(e) => {
        onFocusSeg();
        e.currentTarget.select();
      }}
      onMouseUp={(e) => e.preventDefault()}
      onPaste={(e) => e.preventDefault()}
      onKeyDown={onKey}
      className={cn(
        "h-8 w-9 rounded-md border border-border bg-background text-center text-[13.5px] tabular-nums outline-none",
        "placeholder:text-muted-foreground/70 hover:border-foreground/25 focus:border-ring focus:ring-2 focus:ring-ring/40",
        className,
      )}
    />
  );
}

/** shadcn's date-and-time picker: hour, minute and AM/PM as three text inputs. */
function TimeRow({
  time,
  onChange,
}: {
  time: string;
  onChange: (t: string) => void;
}) {
  const [draft, setDraft] = useState(() => parseTime(time));
  const group = useRef<HTMLDivElement>(null);
  // True while the segment holds one typed digit that a second may follow.
  const pending = useRef([false, false]);

  // Follow the committed time when it changes from outside (e.g. "No time").
  // Adjusted while rendering rather than in an effect, so there is no extra pass.
  const [seenTime, setSeenTime] = useState(time);
  if (time !== seenTime) {
    setSeenTime(time);
    setDraft((d) => {
      const complete = d.h.length === 2 && d.m.length === 2;
      const cur = complete ? to24(Number(d.h), Number(d.m), d.p === "PM") : "";
      if (time === cur) return d;
      if (!time && !complete) return d;
      return parseTime(time);
    });
  }

  const focus = (i: number) => {
    const el = group.current?.querySelectorAll("input")[Math.max(0, Math.min(2, i))];
    el?.focus();
    el?.select();
  };

  function apply(next: { h: string; m: string; p: Period }) {
    setDraft(next);
    // Only a complete, valid time is committed.
    if (next.h.length === 2 && next.m.length === 2) {
      onChange(to24(Number(next.h), Number(next.m), next.p === "PM"));
    }
  }

  const max = [12, 59];
  const min = [1, 0];

  function numKey(i: 0 | 1, k: string) {
    const key = i === 0 ? "h" : "m";
    const cur = draft[key];
    const set = (v: string) => apply({ ...draft, [key]: v });
    if (/^\d$/.test(k)) {
      const d = Number(k);
      if (pending.current[i] && cur.length === 1) {
        const n = Number(cur + k);
        if (n < min[i] || n > max[i]) return;
        pending.current[i] = false;
        set(pad2(n));
        focus(i + 1);
      } else if (d * 10 > max[i]) {
        // Can't grow into a valid two-digit value: complete it now.
        if (i === 0 && d === 0) return;
        pending.current[i] = false;
        set(pad2(d));
        focus(i + 1);
      } else if (i === 0 && d === 0) {
        pending.current[i] = true;
        setDraft({ ...draft, h: "0" });
      } else {
        pending.current[i] = true;
        setDraft({ ...draft, [key]: String(d) });
      }
    } else if (k === "ArrowUp" || k === "ArrowDown") {
      const by = k === "ArrowUp" ? 1 : -1;
      const range = max[i] - min[i] + 1;
      const base =
        cur.length === 2 ? Number(cur) : by > 0 ? min[i] - 1 : max[i] + 1;
      pending.current[i] = false;
      set(pad2(((((base - min[i] + by) % range) + range) % range) + min[i]));
    } else if (k === "Backspace" || k === "Delete") {
      if (cur) {
        pending.current[i] = false;
        // A committed time stays until a full valid time replaces it.
        setDraft({ ...draft, [key]: "" });
      } else if (k === "Backspace" && i > 0) focus(i - 1);
    }
  }

  function periodKey(key: string) {
    const k = key.toLowerCase();
    if (k === "a" || k === "p") apply({ ...draft, p: k === "a" ? "AM" : "PM" });
    else if (k === "arrowup" || k === "arrowdown")
      apply({ ...draft, p: draft.p === "AM" ? "PM" : "AM" });
    else if (k === "backspace") focus(1);
  }

  function press(i: number, key: string) {
    if (key === "ArrowLeft") return focus(i - 1);
    if (key === "ArrowRight") return focus(i + 1);
    if (i === 2) periodKey(key);
    else numKey(i as 0 | 1, key);
  }

  // Named keys (arrows, backspace) arrive here; typed characters are left to
  // the browser and read in `onType`, so IMEs and on-screen keyboards work too.
  function onKey(i: number) {
    return (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Tab" || e.key === "Enter" || e.key === "Escape") return;
      if (e.key.length === 1) return;
      e.preventDefault();
      press(i, e.key);
    };
  }

  function onType(i: number) {
    return (v: string) => {
      const ch = v.slice(-1);
      if (ch) press(i, ch);
    };
  }

  const seg = (i: number) => ({
    onKey: onKey(i),
    onType: onType(i),
    onFocusSeg: () => {
      if (i < 2) pending.current[i] = false;
    },
  });

  return (
    <div className="flex items-center gap-2 border-t border-border p-2.5">
      <div
        ref={group}
        role="group"
        aria-label={t("Time")}
        className="flex flex-1 items-center gap-1.5"
      >
        <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
        <Segment
          {...seg(0)}
          value={draft.h}
          placeholder="--"
          label={t("Hour")}
        />
        <span className="text-muted-foreground">:</span>
        <Segment
          {...seg(1)}
          value={draft.m}
          placeholder="--"
          label={t("Minute")}
        />
        <Segment
          {...seg(2)}
          value={draft.p}
          placeholder={t("AM")}
          label={t("AM or PM")}
          className="uppercase"
        />
      </div>
      {time && (
        <Button variant="ghost" size="sm" onClick={() => onChange("")}>
          {t("No time")}
        </Button>
      )}
    </div>
  );
}
