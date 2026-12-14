"use client"

import * as React from "react"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "cn"
import { Input } from "@/components/ui/input"

/**
 * A date field that looks like the Select dropdowns: full width, the same muted chevron on the right, and
 * "Pick a date" when empty (phones otherwise show a blank box with their own arrow). Tapping anywhere opens the
 * phone's or browser's own date picker.
 */
function DateInput({ className, value, placeholder = "Pick a date", ...props }: Omit<React.ComponentProps<"input">, "type"> & { value: string }) {
  return (
    <div className={cn("relative w-full", className)}>
      <Input
        type="date"
        value={value}
        className={cn(
          "peer appearance-none pr-10 text-left",
          // the native picker button covers the whole field, invisibly, so a tap anywhere opens the picker
          "[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0",
          "[&::-webkit-date-and-time-value]:text-left",
          // empty: hide the browser's dd/mm/yyyy until it's being typed into, and show the placeholder instead
          !value && "text-transparent focus:text-ink"
        )}
        {...props}
      />
      {!value ? (
        <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base text-muted-foreground peer-focus:hidden">{placeholder}</span>
      ) : null}
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  )
}

export { DateInput }
