import { useState } from "react";
import { CalendarIcon, XIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatDue, formatDueAt, fromIso, toIsoDate } from "@/lib/dates";

const QUICK = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
];

function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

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
          {variant === "field" && <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />}
          <span className="whitespace-nowrap">{value ? (time ? formatDueAt(value, time) : formatDue(value)) : placeholder}</span>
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
        <div className="flex items-center gap-1.5 border-t border-border p-2.5">
          {QUICK.map((q) => (
            <Button
              key={q.label}
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={() => pick(toIsoDate(addDays(new Date(), q.days)))}
            >
              {q.label}
            </Button>
          ))}
          {value && (
            <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Clear date" title="Clear date" onClick={() => pick("")}>
              <XIcon />
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/** `HH:MM` from a 12-hour clock. */
function to24(hour: string, minute: string, pm: boolean) {
  const h = (Number(hour) % 12) + (pm ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${minute}`;
}

function TimeRow({ time, onChange }: { time: string; onChange: (t: string) => void }) {
  const [h24, m] = time ? time.split(":") : ["", ""];
  const pm = time ? Number(h24) >= 12 : false;
  const h12 = time ? String(Number(h24) % 12 || 12) : "";
  // A minute that isn't a multiple of 5 (set elsewhere) stays pickable.
  const minutes = m && !MINUTES.includes(m) ? [...MINUTES, m].sort() : MINUTES;
  return (
    <div className="flex items-center gap-2 border-t border-border px-2.5 py-2.5">
      <span className="text-[13px] font-medium text-muted-foreground">Time</span>
      <Select value={h12} onValueChange={(v) => onChange(to24(v, m || "00", pm))}>
        <SelectTrigger className="h-8 w-[64px]" aria-label="Hour">
          <SelectValue placeholder="--" />
        </SelectTrigger>
        <SelectContent className="max-h-56">
          {HOURS.map((x) => (
            <SelectItem key={x} value={x}>
              {x}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-muted-foreground">:</span>
      <Select value={m} onValueChange={(v) => onChange(to24(h12 || "9", v, pm))}>
        <SelectTrigger className="h-8 w-[64px]" aria-label="Minute">
          <SelectValue placeholder="--" />
        </SelectTrigger>
        <SelectContent className="max-h-56">
          {minutes.map((x) => (
            <SelectItem key={x} value={x}>
              {x}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={time ? (pm ? "pm" : "am") : ""} onValueChange={(v) => onChange(to24(h12 || "9", m || "00", v === "pm"))}>
        <SelectTrigger className="h-8 w-[64px]" aria-label="AM or PM">
          <SelectValue placeholder="--" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="am">AM</SelectItem>
          <SelectItem value="pm">PM</SelectItem>
        </SelectContent>
      </Select>
      {time && (
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onChange("")}>
          No time
        </Button>
      )}
    </div>
  );
}
