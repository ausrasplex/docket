"use client"

import { useState } from "react"
import { DoorOpen, Hammer, Lamp, Paintbrush, Search } from "lucide-react"
import { cn } from "cn"
import { Popover as PopoverPrimitive } from "radix-ui"
import { PickerItem, PickerMenu, PickerTrigger } from "@/components/dropdown"
import type { Target } from "@/app/(app)/documents/actions"

export type TargetOption = { type: Target["type"]; id: string; name: string; detail?: string }

const same = (a: Target, b: Target) => a.type === b.type && a.id === b.id

const GROUPS = [
  { type: "fixture", title: "Items", icon: Lamp },
  { type: "space", title: "Rooms", icon: DoorOpen },
  { type: "job", title: "Jobs", icon: Hammer },
  { type: "finish", title: "Paint and Finishes", icon: Paintbrush },
] as const

/**
 * Items (with their parts), rooms, jobs and finishes, each as a Select-style dropdown that shows what's ticked
 * when closed. A search box appears once the list gets long; searching narrows each group's menu and hides
 * groups with no match. Picks one place, or with `multiple` ticks several; `pinned` places are listed first.
 */
export function TargetPicker({
  options,
  value,
  onChange,
  multiple = false,
  pinned = [],
  label = "File To",
}: {
  options: TargetOption[]
  value: Target[]
  onChange: (t: Target[]) => void
  multiple?: boolean
  pinned?: Target[]
  label?: string
}) {
  const [q, setQ] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  const needle = q.trim().toLowerCase()
  const matched = needle ? options.filter((o) => `${o.name} ${o.detail ?? ""}`.toLowerCase().includes(needle)) : options
  const isPinned = (o: TargetOption) => pinned.some((p) => same(p, o))
  const shown = [...matched.filter(isPinned), ...matched.filter((o) => !isPinned(o))]
  const groups = GROUPS.map((g) => ({
    ...g,
    list: shown.filter((o) => o.type === g.type),
    ticked: options.filter((o) => o.type === g.type && value.some((v) => same(v, o))),
  })).filter((g) => g.list.length)

  const toggle = (o: TargetOption, on: boolean) => {
    const t = { type: o.type, id: o.id }
    if (multiple) onChange(on ? value.filter((v) => !same(v, t)) : [...value, t])
    else {
      onChange(on ? [] : [t])
      setOpen(null)
    }
  }

  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <span className="text-[13px] font-bold text-muted-foreground">
        {label}
        {multiple && value.length ? <span className="font-semibold"> · {value.length} ticked</span> : null}
      </span>
      {options.length > 10 ? (
        <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface2 px-3.5">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a room or item" className="w-full bg-transparent text-base outline-none" />
        </label>
      ) : null}
      {!options.length ? <p className="text-sm text-muted-foreground">Add rooms or items first, then file to them.</p> : null}
      {groups.map((g) => {
        const summary = g.ticked.length ? g.ticked.map((o) => o.name).join(", ") : multiple ? "None ticked" : "None"
        return (
          <PopoverPrimitive.Root key={g.type} modal open={open === g.type} onOpenChange={(o) => setOpen(o ? g.type : null)}>
            <PopoverPrimitive.Trigger asChild>
              <PickerTrigger>
                <g.icon className="size-4 flex-none text-muted-foreground" />
                <span className="flex-none text-[13px] font-bold">{g.title}</span>
                <span className={cn("min-w-0 flex-1 truncate text-right text-sm", g.ticked.length && !needle ? "font-semibold" : "text-muted-foreground")}>
                  {needle ? `${g.list.length} match${g.list.length === 1 ? "" : "es"}` : summary}
                </span>
              </PickerTrigger>
            </PopoverPrimitive.Trigger>
            <PickerMenu label={g.title} multiple={multiple}>
              {g.list.map((o) => {
                const on = value.some((v) => same(v, o))
                return (
                  <PickerItem key={o.type + o.id} selected={on} onSelect={() => toggle(o, on)}>
                    {o.name}
                    {o.detail ? <span className="font-medium text-muted-foreground"> · {o.detail}</span> : null}
                  </PickerItem>
                )
              })}
            </PickerMenu>
          </PopoverPrimitive.Root>
        )
      })}
      {needle && !groups.length ? <p className="text-sm text-muted-foreground">Nothing matches “{q}”.</p> : null}
    </div>
  )
}
