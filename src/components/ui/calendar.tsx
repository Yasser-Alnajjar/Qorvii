import * as React from "react";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  const d = getDefaultClassNames();
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        root: cn("w-fit", d.root),
        months: cn("relative flex flex-col gap-4", d.months),
        month: cn("flex w-full flex-col gap-3", d.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between", d.nav),
        button_previous: cn(
          "inline-flex size-8 items-center justify-center rounded-lg hover:bg-accent disabled:opacity-40",
          d.button_previous,
        ),
        button_next: cn(
          "inline-flex size-8 items-center justify-center rounded-lg hover:bg-accent disabled:opacity-40",
          d.button_next,
        ),
        month_caption: cn("flex h-8 items-center justify-center text-sm font-semibold", d.month_caption),
        weekdays: cn("flex", d.weekdays),
        weekday: cn("w-9 text-center text-[12px] font-medium text-muted-foreground", d.weekday),
        week: cn("mt-1 flex w-full", d.week),
        day: cn("size-9 p-0 text-center text-sm", d.day),
        day_button: cn(
          "inline-flex size-9 items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          d.day_button,
        ),
        selected: "[&>button]:bg-primary [&>button]:text-primary-foreground [&>button:hover]:bg-primary",
        today: "[&>button]:font-bold [&>button]:text-primary [&>button]:ring-1 [&>button]:ring-primary/40",
        outside: "text-muted-foreground opacity-50",
        disabled: "opacity-30",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: c }) =>
          orientation === "left" ? (
            <ChevronLeftIcon className={cn("size-4", c)} />
          ) : (
            <ChevronRightIcon className={cn("size-4", c)} />
          ),
      }}
      {...props}
    />
  );
}

export { Calendar };
