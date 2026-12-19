"use client"

import { useRef, useState } from "react"
import { X } from "lucide-react"
import { cn } from "cn"
import { Input } from "@/components/ui/input"
import { FieldLabel } from "@/components/drawer"
import { knownStores, knownTags } from "@/app/(app)/store-actions"

// Small form pieces shared by the drawers (Folio style: titled sections, chip choices, brand suggestions).

export function Section({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="-mb-1 border-t border-line pt-4">
      <h3 className="text-[15px] font-bold">{title}</h3>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function Chips({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-2">
      <span className="text-[13px] font-bold text-muted-foreground">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold",
        on ? "bg-primary text-primary-foreground" : "border border-outline bg-surface hover:bg-surface2"
      )}
    >
      {children}
    </button>
  )
}

/**
 * Things you've typed before, as tappable chips (Store, Brand, Where To, colours, sizes), in a panel that floats
 * under the box like a dropdown menu, so nothing below moves. Put it beside the box inside a `relative` wrapper.
 * Tapping a chip fills the box; the box keeps focus, so the keyboard stays up.
 */
export function SuggestionChips({ options, onPick, tone = "t2" }: { options: string[]; onPick: (v: string) => void; tone?: "t1" | "t2" | "t3" }) {
  if (!options.length) return null
  const colours = { t1: "bg-t1 hover:bg-a1", t2: "bg-t2 hover:bg-a2", t3: "bg-t3 hover:bg-a3" }[tone]
  return (
    <div
      role="listbox"
      aria-label="Suggestions"
      className="scroll-shadows absolute inset-x-0 top-full z-50 mt-1 max-h-44 overflow-y-auto rounded-[20px] border border-line bg-surface p-2 shadow-menu"
    >
      <span className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="option"
            aria-selected={false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(o)}
            className={`min-h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${colours}`}
          >
            {o}
          </button>
        ))}
      </span>
    </div>
  )
}

/** Suggestions matching what's typed, leaving out an exact match. */
export function matching(options: string[], value: string, max = 8) {
  const q = value.trim().toLowerCase()
  return options.filter((o) => o.toLowerCase().includes(q) && o.toLowerCase() !== q).slice(0, max)
}

/**
 * Where it was bought: type a shop, and shops used before (on any item or paint) are offered underneath,
 * like brands. They're fetched the first time the field is used.
 */
export function StoreField({ value, onChange, placeholder = "Bunnings" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [focused, setFocused] = useState(false)
  const [stores, setStores] = useState<string[] | null>(null)
  const load = () => {
    if (stores) return
    setStores([])
    knownStores()
      .then(setStores)
      .catch(() => setStores([]))
  }
  const q = value.trim().toLowerCase()
  const matches = (stores ?? []).filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q).slice(0, 8)
  return (
    <FieldLabel label="Where Bought" hint="The shop or supplier, for buying another to match.">
      <div className="relative">
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => {
            setFocused(true)
            load()
          }}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          autoComplete="off"
        />
        {focused ? <SuggestionChips options={matches} onPick={onChange} tone="t2" /> : null}
      </div>
    </FieldLabel>
  )
}

/** Type a brand; matching brands you've used before are offered underneath. */
export function BrandField({
  value,
  onChange,
  brands,
  placeholder = "Daikin",
}: {
  value: string
  onChange: (v: string) => void
  brands: string[]
  placeholder?: string
}) {
  const [focused, setFocused] = useState(false)
  const q = value.trim().toLowerCase()
  const matches = brands.filter((b) => b.toLowerCase().includes(q) && b.toLowerCase() !== q).slice(0, 6)
  const known = brands.some((b) => b.toLowerCase() === q)
  return (
    <FieldLabel label="Brand" hint={q && !known ? `“${value.trim()}” will be added as a new brand.` : undefined}>
      <div className="relative">
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          autoComplete="off"
        />
        {focused ? <SuggestionChips options={matches} onPick={onChange} tone="t1" /> : null}
      </div>
    </FieldLabel>
  )
}

/** "Silver, Cream" ⇄ ["Silver", "Cream"]: several tags kept in one text field. */
export const splitTags = (v: string) => v.split(",").map((t) => t.trim()).filter(Boolean)
const joinTags = (tags: string[]) => tags.join(", ")

/**
 * Several short values as removable chips (an item's colours or sizes), kept as one comma-joined text value.
 * Type and press Enter or a comma to add one; tap a suggestion chip (values used on other items) to add it;
 * Backspace in the empty box removes the last. Whatever is typed when you leave the box is added too.
 */
export function TagField({
  label,
  hint,
  field,
  value,
  onChange,
  placeholder,
  tone = "t1",
}: {
  label: string
  hint?: string
  /** which values to suggest */
  field: "colour" | "size"
  value: string
  onChange: (v: string) => void
  placeholder?: string
  tone?: "t1" | "t2" | "t3"
}) {
  const [text, setText] = useState("")
  const [focused, setFocused] = useState(false)
  const [known, setKnown] = useState<string[] | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const tags = splitTags(value)
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase())
  const add = (raw: string) => {
    const t = raw.replace(/,/g, " ").replace(/\s+/g, " ").trim()
    setText("")
    if (t && !has(t)) onChange(joinTags([...tags, t]))
  }
  const remove = (t: string) => onChange(joinTags(tags.filter((x) => x !== t)))
  const load = () => {
    if (known) return
    setKnown([])
    knownTags(field)
      .then(setKnown)
      .catch(() => setKnown([]))
  }
  const q = text.trim().toLowerCase()
  const suggestions = (known ?? []).filter((k) => !has(k) && k.toLowerCase().includes(q)).slice(0, 10)
  const chip = { t1: "bg-t1", t2: "bg-t2", t3: "bg-t3" }[tone]

  return (
    <FieldLabel label={label} hint={hint}>
      <div className="relative">
        {/* the box: chosen tags, then the typing space; tapping anywhere in it types */}
        <div
          onClick={() => input.current?.focus()}
          className={cn(
            "flex min-h-12 w-full cursor-text flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface2 px-2 py-1.5",
            focused && "border-sel ring-2 ring-sel-soft"
          )}
        >
          {tags.map((t) => (
            <span key={t} className={cn("flex min-h-8 items-center gap-1 rounded-full pr-1 pl-3 text-[13px] font-semibold", chip)}>
              {t}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  remove(t)
                }}
                aria-label={`Remove ${t}`}
                className="flex size-6 cursor-pointer items-center justify-center rounded-full hover:bg-black/10"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              const v = e.target.value
              // a typed or pasted comma finishes the tag (paste "Silver, Cream" for two)
              if (v.includes(",")) {
                const parts = v.split(",")
                const rest = parts.pop() ?? ""
                const fresh = parts.map((x) => x.trim()).filter((x) => x && !has(x))
                const unique = fresh.filter((x, i) => fresh.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)
                if (unique.length) onChange(joinTags([...tags, ...unique]))
                setText(rest.trimStart())
              } else setText(v)
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault() // don't save the drawer
                add(text)
              } else if (e.key === "Backspace" && !text && tags.length) remove(tags[tags.length - 1])
            }}
            onFocus={() => {
              setFocused(true)
              load()
            }}
            onBlur={() => {
              add(text)
              setTimeout(() => setFocused(false), 150)
            }}
            placeholder={tags.length ? "Add another" : placeholder}
            aria-label={label}
            autoComplete="off"
            enterKeyHint="done"
            className="h-8 min-w-24 flex-1 bg-transparent px-1.5 text-base text-ink outline-none placeholder:text-muted-foreground"
          />
        </div>
        {focused ? <SuggestionChips options={suggestions} onPick={add} tone={tone} /> : null}
      </div>
    </FieldLabel>
  )
}
