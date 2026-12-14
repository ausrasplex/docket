"use client"

import { forwardRef, useId } from "react"
import { Check, ChevronDown } from "lucide-react"
import { cn } from "cn"
import { Popover as PopoverPrimitive } from "radix-ui"
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue, selectContentClass, selectItemClass, selectTriggerClass } from "@/components/ui/select"

/** Radix Select can't hold an empty value, so "none" gets its own. */
export const NONE = "__none"

/** A labelled single-choice dropdown in the drawer's field style; children are SelectItems. */
export function Dropdown({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-[13px] font-bold text-muted-foreground">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-labelledby={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-80">
          {children}
        </SelectContent>
      </Select>
    </div>
  )
}

/**
 * A dropdown over a list of words that can also be left blank ("" is the `none` choice). A saved value that's no
 * longer in the list still shows, so editing an old record doesn't lose it.
 */
export function WordDropdown({ label, value, onChange, options, none = "None" }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[]; none?: string }) {
  const all = value && !options.includes(value) ? [...options, value] : options
  return (
    <Dropdown label={label} value={value || NONE} onChange={(v) => onChange(v === NONE ? "" : v)}>
      <SelectItem value={NONE}>{none}</SelectItem>
      <SelectSeparator />
      {all.map((o) => (
        <SelectItem key={o} value={o}>
          {o}
        </SelectItem>
      ))}
    </Dropdown>
  )
}

/** The closed face of a hand-rolled picker, styled exactly like a Select trigger. */
export const PickerTrigger = forwardRef<HTMLButtonElement, React.ComponentProps<"button">>(function PickerTrigger({ className, children, ...props }, ref) {
  return (
    <button ref={ref} type="button" data-size="default" className={cn(selectTriggerClass, "w-full cursor-pointer text-left", className)} {...props}>
      {children}
      <ChevronDown className="pointer-events-none size-4 text-muted-foreground" />
    </button>
  )
})

/** Up/down/Home/End move between the items of an open picker, like a Select's menu. */
function moveFocus(e: React.KeyboardEvent<HTMLDivElement>) {
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"]
  if (!keys.includes(e.key)) return
  e.preventDefault()
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-slot=picker-item]")]
  if (!items.length) return
  const at = items.indexOf(document.activeElement as HTMLElement)
  const next =
    e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key === "ArrowDown" ? Math.min(at + 1, items.length - 1) : Math.max(at - 1, 0)
  items[next].focus()
}

/**
 * The open menu of a hand-rolled picker, styled exactly like a Select's menu and as wide as its trigger. Modal, so
 * it gets its own scroll lock and scrolls properly inside a drawer.
 */
export function PickerMenu({ label, multiple = true, className, children }: { label: string; multiple?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        role="listbox"
        aria-label={label}
        aria-multiselectable={multiple || undefined}
        align="start"
        sideOffset={4}
        collisionPadding={8}
        onOpenAutoFocus={(e) => {
          // like a Select: land on the first ticked item, else the first
          e.preventDefault()
          const el = e.currentTarget as HTMLElement
          ;(el.querySelector<HTMLElement>("[data-slot=picker-item][aria-selected=true]") ?? el.querySelector<HTMLElement>("[data-slot=picker-item]"))?.focus()
        }}
        onKeyDown={moveFocus}
        className={cn(
          selectContentClass,
          "scroll-shadows max-h-[min(20rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) origin-(--radix-popover-content-transform-origin) p-1.5 outline-none",
          className
        )}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}

/** One choice in an open picker, styled exactly like a Select item: tick on the right when chosen. */
export function PickerItem({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-slot="picker-item"
      onClick={onSelect}
      // a Select item takes focus under the pointer, so hover and keyboard share one highlight
      onPointerMove={(e) => e.currentTarget.focus({ preventScroll: true })}
      className={cn(selectItemClass, "cursor-pointer text-left")}
    >
      <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">{selected ? <Check /> : null}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  )
}

/** A labelled dropdown that ticks several: closed, it lists what's ticked; open, the Select-style menu stays open while you tick. */
export function MultiDropdown({
  label,
  options,
  value,
  onChange,
  placeholder = "None ticked",
}: {
  label: string
  options: { id: string; name: string }[]
  value: string[]
  onChange: (v: string[]) => void
  placeholder?: string
}) {
  const id = useId()
  const ticked = options.filter((o) => value.includes(o.id))
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-[13px] font-bold text-muted-foreground">
        {label}
        {ticked.length > 1 ? <span className="font-semibold"> · {ticked.length} ticked</span> : null}
      </span>
      <PopoverPrimitive.Root modal>
        <PopoverPrimitive.Trigger asChild>
          <PickerTrigger aria-labelledby={id} data-placeholder={ticked.length ? undefined : ""}>
            <span className="min-w-0 flex-1 truncate">{ticked.length ? ticked.map((o) => o.name).join(", ") : placeholder}</span>
          </PickerTrigger>
        </PopoverPrimitive.Trigger>
        <PickerMenu label={label}>
          {options.map((o) => {
            const on = value.includes(o.id)
            return (
              <PickerItem key={o.id} selected={on} onSelect={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}>
                {o.name}
              </PickerItem>
            )
          })}
        </PickerMenu>
      </PopoverPrimitive.Root>
    </div>
  )
}
