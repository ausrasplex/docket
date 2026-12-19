"use client"

import { useState, useSyncExternalStore, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronRight, DoorOpen, FileText, HandHelping, Link2, ListOrdered, Loader2, ShieldAlert, ShieldCheck, ShieldX, Tag } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { reorderFixtures } from "./actions"
import { cn } from "cn"
import { withoutAdd } from "@/components/shell/header-action"
import { CATEGORIES, category, type WarrantyState } from "@/lib/fixtures"
import { money, plural } from "@/lib/format"
import type { FixtureCategory } from "@/generated/prisma/enums"
import { BLANK_FIXTURE, FixtureDrawer } from "./fixture-drawer"
import { CategoryTile } from "@/components/fixtures/category-tile"
import { DUE_TONE } from "@/lib/service"
import { CardMenu } from "./card-menu"
import { matches, useFixturesSearch } from "./fixtures-search"

export type FixtureCard = {
  id: string
  photo: string | null
  /** a service or rego that's due soon or overdue */
  due: { tone: "soon" | "overdue"; text: string } | null
  name: string
  category: FixtureCategory
  makeModel: string
  room: string | null
  roomId: string | null
  portable: boolean
  /** when it was added (ISO), for Recently Added */
  createdAt: string
  parts: number
  /** shows Log Service in the card's menu */
  serviceEnabled: boolean
  /** who has it, when it's lent out */
  lentTo: string | null
  /** how many other items it Works With */
  worksWith: number
  docs: number
  warranty: WarrantyState
  /** the lowest and highest recorded shop price, when it's tracked */
  prices: { low: number; high: number } | null
  /** everything search looks in, lower-case: name, brand, model, serial, notes, category, room, its parts */
  search: string
}

/** An archived item or part, for search's Include Archived. */
export type ArchivedHit = {
  id: string
  name: string
  category: FixtureCategory
  photo: string | null
  /** "Kitchen · Part of Dishwasher" */
  detail: string
  search: string
}

type SortKey = "custom" | "name" | "recent"
const SORTS: { id: SortKey; label: string }[] = [
  { id: "custom", label: "Custom Order" },
  { id: "name", label: "Name A–Z" },
  { id: "recent", label: "Recently Added" },
]
/** the last sort picked, per device */
const SORT_KEY = "docket.fixtures.sort"
function readSort(): SortKey {
  try {
    const v = localStorage.getItem(SORT_KEY)
    return SORTS.some((x) => x.id === v) ? (v as SortKey) : "custom"
  } catch {
    return "custom"
  }
}
function subscribeSort(onChange: () => void) {
  window.addEventListener(SORT_KEY, onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(SORT_KEY, onChange)
    window.removeEventListener("storage", onChange)
  }
}
/** the room group an item is listed under */
const groupOf = (i: { roomId: string | null; portable: boolean }) => i.roomId ?? (i.portable ? "portable" : "none")

const WARRANTY_TONE = { ok: "bg-t3", soon: "bg-t2", expired: "bg-danger-soft text-danger", none: "" } as const

export function FixturesList({
  items: allItems,
  archived,
  rooms,
  brands,
  canEdit,
  openAdd,
  presetRoom,
}: {
  items: FixtureCard[]
  archived: ArchivedHit[]
  rooms: { id: string; name: string }[]
  brands: string[]
  canEdit: boolean
  openAdd: boolean
  presetRoom: string | null
}) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  const [open, setOpen] = useState(openAdd && canEdit)
  // Add Item (beside the title) and the Add menu link here with ?add=1, even when this page is already open
  const [lastAdd, setLastAdd] = useState(openAdd)
  if (openAdd !== lastAdd) {
    setLastAdd(openAdd)
    if (openAdd && canEdit) setOpen(true)
  }
  const [initial] = useState(() => ({ ...BLANK_FIXTURE, spaceId: presetRoom }))
  const onOpenChange = (o: boolean) => {
    setOpen(o)
    if (!o && openAdd) router.replace(withoutAdd(path, params), { scroll: false }) // drop ?add=1 so a refresh doesn't reopen it
  }

  // searching (the header's Search) narrows the list to matches, keeping the room groups
  const search = useFixturesSearch()
  const q = search?.open ? search.q.trim() : ""
  const found = q ? allItems.filter((i) => matches(i.search, q)) : allItems

  // ── sort, filter and Custom order ──
  // the sort you last picked, on this device (Custom until the page is in the browser)
  const sort = useSyncExternalStore(subscribeSort, readSort, () => "custom" as SortKey)
  const setSort = (v: SortKey) => {
    if (v !== "custom") setEditing(false)
    try {
      localStorage.setItem(SORT_KEY, v)
    } catch {}
    window.dispatchEvent(new Event(SORT_KEY))
  }
  const [cat, setCat] = useState<FixtureCategory | null>(null)
  const [room, setRoom] = useState<string>("all") // a room id, "portable", "none" or "all"
  const [editing, setEditingState] = useState(false)
  const setEditing = (v: boolean) => {
    setEditingState(v)
    if (v) {
      setCat(null)
      setRoom("all")
    }
  }
  // the Custom order shown while moving items (saved after each move), until the page's own data catches up
  const [order, setOrder] = useState<string[] | null>(null)
  const [saving, startSave] = useTransition()
  // items arrive in Custom order (sortOrder, then name); one added meanwhile goes at the end, one removed drops out
  const ids = order
    ? [...order.filter((id) => allItems.some((i) => i.id === id)), ...allItems.filter((i) => !order.includes(i.id)).map((i) => i.id)]
    : allItems.map((i) => i.id)
  const pos = new Map(ids.map((id, n) => [id, n]))
  const by: Record<SortKey, (a: FixtureCard, b: FixtureCard) => number> = {
    custom: (a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0),
    name: (a, b) => a.name.localeCompare(b.name, "en-AU", { numeric: true }),
    recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  }
  const items = found.filter((i) => (!cat || i.category === cat) && (room === "all" || groupOf(i) === room)).sort(by[sort])
  const cats = CATEGORIES.filter((k) => allItems.some((i) => i.category === k.id))
  const roomChoices = [
    ...rooms.filter((r) => allItems.some((i) => i.roomId === r.id)).map((r) => ({ id: r.id, name: r.name })),
    ...(allItems.some((i) => groupOf(i) === "portable") ? [{ id: "portable", name: "Portable" }] : []),
    ...(allItems.some((i) => groupOf(i) === "none") ? [{ id: "none", name: "No Room" }] : []),
  ]
  const filtered = !!cat || room !== "all"

  /** Moves an item one place up or down within its room, and saves the order. */
  const siblings = (id: string) => {
    const me = allItems.find((i) => i.id === id)!
    return allItems.filter((i) => groupOf(i) === groupOf(me)).sort(by.custom).map((i) => i.id)
  }
  const move = (id: string, dir: -1 | 1) => {
    const sib = siblings(id)
    const other = sib[sib.indexOf(id) + dir]
    if (!other) return
    const next = [...ids]
    const a = next.indexOf(id)
    const b = next.indexOf(other)
    ;[next[a], next[b]] = [next[b], next[a]]
    setOrder(next)
    startSave(async () => {
      const r = await reorderFixtures(next)
      if (!r.ok) {
        toast.error(r.error)
        setOrder(null)
      }
    })
  }
  const canMove = (id: string, dir: -1 | 1) => {
    const sib = siblings(id)
    const n = sib.indexOf(id)
    return dir === -1 ? n > 0 : n < sib.length - 1
  }
  const archivedHits = q && search?.archived ? archived.filter((a) => matches(a.search, q)) : []

  // grouped by room, in the rooms' own order; then portable items; items without a room last
  const groups = [
    ...rooms.map((r) => ({ id: r.id, name: r.name, list: items.filter((i) => i.roomId === r.id) })),
    { id: "portable", name: "Portable", list: items.filter((i) => !i.roomId && i.portable) },
    { id: "none", name: "No Room", list: items.filter((i) => !i.roomId && !i.portable) },
  ].filter((g) => g.list.length)

  return (
    <>
      {allItems.length ? (
        <div className="flex flex-col gap-3 desk:flex-row desk:items-center">
          {cats.length > 1 ? (
            <div role="group" aria-label="Filter by category" className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 desk:mx-0 desk:flex-wrap desk:px-0">
              {[{ id: null as FixtureCategory | null, label: "All" }, ...cats.map((k) => ({ id: k.id as FixtureCategory | null, label: k.label }))].map((c) => (
                <button
                  key={c.id ?? "all"}
                  type="button"
                  aria-pressed={c.id === cat}
                  onClick={() => {
                    setCat(c.id)
                    setEditingState(false)
                  }}
                  className={cn(
                    "flex min-h-11 flex-none cursor-pointer items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap",
                    c.id === cat ? "bg-primary text-primary-foreground" : "border border-outline bg-surface hover:bg-surface2"
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="hidden flex-1 desk:block" />
          )}
          <div className="flex flex-wrap items-center gap-2 desk:flex-nowrap">
            {roomChoices.length > 1 ? (
              <Select
                value={room}
                onValueChange={(v) => {
                  setRoom(v)
                  setEditingState(false)
                }}
              >
                <SelectTrigger aria-label="Filter by room" className="h-11 min-w-0 flex-1 desk:w-44 desk:flex-none">
                  <DoorOpen className="text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="all">All Rooms</SelectItem>
                  {roomChoices.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger aria-label="Sort items" className="h-11 min-w-0 flex-1 desk:w-48 desk:flex-none">
                <ArrowUpDown className="text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {SORTS.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canEdit && sort === "custom" && !q ? (
              <Button variant={editing ? "default" : "outline"} className="h-11 flex-none" onClick={() => setEditing(!editing)}>
                {editing ? <Check /> : <ListOrdered />}
                {editing ? "Done" : "Edit Order"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {editing ? (
        <p className="-mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          Move items with the arrows, within each room. This order is shared with everyone in the household.
        </p>
      ) : null}
      {filtered && !q && !groups.length ? (
        <p className="rounded-2xl bg-surface2 px-4 py-6 text-center text-sm font-medium text-muted-foreground">No items match those filters.</p>
      ) : null}
      {q && !groups.length && !archivedHits.length ? (
        <p className="rounded-2xl bg-surface2 px-4 py-6 text-center text-sm font-medium text-muted-foreground">
          No items match “{q}”.{search?.archived ? "" : " Turn on Include Archived (the box icon) to look in archived items too."}
        </p>
      ) : null}
      {groups.map((g) => (
        <section key={g.id} className="flex flex-col gap-3">
          <h2>{g.name}</h2>
          <div className="grid grid-cols-1 gap-3 desk:grid-cols-3">
            {g.list.map((f) => {
              const c = category(f.category)
              return (
                <div key={f.id} className="relative">
                <CardShell editing={editing} href={`/fixtures/${f.id}`}>
                  <div className={cn("flex items-center gap-3", canEdit && (editing ? "pr-20" : "pr-9"))}>
                    <CategoryTile value={f.category} src={f.photo} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[15px] font-bold">{f.name}</span>
                      <span className="truncate text-xs font-medium text-muted-foreground">{f.makeModel || c.label}</span>
                    </span>
                    {canEdit ? null : <ChevronRight className="cardarrow size-5 text-muted-foreground" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                    {f.due ? <span className={cn("rounded-full px-2.5 py-1", DUE_TONE[f.due.tone])}>{f.due.text}</span> : null}
                    {f.warranty.tone !== "none" ? (
                      <span className={cn("flex items-center gap-1 rounded-full px-2.5 py-1", WARRANTY_TONE[f.warranty.tone])} title={f.warranty.text}>
                        <WarrantyIcon tone={f.warranty.tone} />
                        {f.warranty.date}
                        <span className="sr-only">{f.warranty.text}</span>
                      </span>
                    ) : null}
                    {f.parts ? <span className="rounded-full bg-surface2 px-2.5 py-1">{plural(f.parts, "part")}</span> : null}
                    {f.lentTo ? (
                      <span className="flex items-center gap-1 rounded-full bg-t2 px-2.5 py-1" title={`Lent to ${f.lentTo}`}>
                        <HandHelping className="size-3.5" />
                        {f.lentTo}
                      </span>
                    ) : null}
                    {f.worksWith ? (
                      <span className="flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1" title={`Works with ${plural(f.worksWith, "other item")}`}>
                        <Link2 className="size-3.5" />
                        {f.worksWith}
                        <span className="sr-only"> linked {f.worksWith === 1 ? "item" : "items"}</span>
                      </span>
                    ) : null}
                    <span className="flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1">
                      <FileText className="size-3.5" />
                      {f.docs}
                    </span>
                    {f.prices ? (
                      f.prices.low === f.prices.high ? (
                        <span className="flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 tabular-nums" title="Shop price recorded (unchanged so far)">
                          <Tag className="size-3.5" />
                          {money(f.prices.low)}
                        </span>
                      ) : (
                        <>
                          <span className="flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 tabular-nums" title="Lowest shop price recorded">
                            <ArrowDown className="size-3.5" />
                            <span className="sr-only">Lowest</span>
                            {money(f.prices.low)}
                          </span>
                          <span className="flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 tabular-nums" title="Highest shop price recorded">
                            <ArrowUp className="size-3.5" />
                            <span className="sr-only">Highest</span>
                            {money(f.prices.high)}
                          </span>
                        </>
                      )
                    ) : null}
                  </div>
                </CardShell>
                {/* outside the link, so opening the menu doesn't open the item */}
                {editing ? (
                  <span className="absolute top-3.5 right-3 flex gap-1">
                    <Button variant="outline" size="icon-sm" disabled={!canMove(f.id, -1)} onClick={() => move(f.id, -1)} aria-label={`Move ${f.name} up`}>
                      <ArrowUp />
                    </Button>
                    <Button variant="outline" size="icon-sm" disabled={!canMove(f.id, 1)} onClick={() => move(f.id, 1)} aria-label={`Move ${f.name} down`}>
                      <ArrowDown />
                    </Button>
                  </span>
                ) : canEdit ? (
                  <div className="absolute top-4 right-3">
                    <CardMenu id={f.id} name={f.name} serviceEnabled={f.serviceEnabled} canLend={f.portable && !f.lentTo} />
                  </div>
                ) : null}
                </div>
              )
            })}
          </div>
        </section>
      ))}

      {archivedHits.length ? (
        <section className="flex flex-col gap-3">
          <h2>Archived</h2>
          <div className="grid grid-cols-1 gap-3 desk:grid-cols-3">
            {archivedHits.map((a) => (
              <Link key={a.id} href={`/fixtures/${a.id}`} className="lift group flex items-center gap-3 rounded-3xl bg-surface p-4">
                <CategoryTile value={a.category} src={a.photo} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-bold">{a.name}</span>
                  <span className="truncate text-xs font-medium text-muted-foreground">{a.detail}</span>
                </span>
                <span className="flex-none rounded-full bg-surface2 px-2.5 py-1 text-xs font-semibold">Archived</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <FixtureDrawer open={open} onOpenChange={onOpenChange} initial={initial} rooms={rooms} brands={brands} />
    </>
  )
}

function WarrantyIcon({ tone }: { tone: WarrantyState["tone"] }) {
  const Icon = tone === "expired" ? ShieldX : tone === "soon" ? ShieldAlert : ShieldCheck
  return <Icon className="size-3.5" aria-hidden="true" />
}

/** An item card: a link to the item, or (while moving items with Edit Order) a plain box, so a stray tap stays put. */
function CardShell({ editing, href, children }: { editing: boolean; href: string; children: React.ReactNode }) {
  const cls = "flex h-full flex-col gap-3 rounded-3xl bg-surface p-4"
  return editing ? (
    <div className={cls}>{children}</div>
  ) : (
    <Link href={href} className={cn("lift group", cls)}>
      {children}
    </Link>
  )
}
