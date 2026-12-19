"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowDown, ArrowUp, ChevronRight, FileText, HandHelping, Link2, Loader2, ShieldAlert, ShieldCheck, ShieldX, Tag, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { SelectItem } from "@/components/ui/select"
import { reorderRooms } from "../rooms/actions"
import { Drawer } from "@/components/drawer"
import { Dropdown } from "@/components/dropdown"
import { cn } from "cn"
import { withoutAdd } from "@/components/shell/header-action"
import { CATEGORIES, category, type WarrantyState } from "@/lib/fixtures"
import { money, plural } from "@/lib/format"
import type { FixtureCategory } from "@/generated/prisma/enums"
import { BLANK_FIXTURE, FixtureDrawer } from "./fixture-drawer"
import { CategoryTile } from "@/components/fixtures/category-tile"
import { DUE_TONE } from "@/lib/service"
import { CardMenu } from "./card-menu"
import { ITEM_SORTS, matches, ROOM_SORTS, useFixturesSearch, type ItemSort, type RoomSort } from "./fixtures-search"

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
  const archivedHits = q && search?.archived ? archived.filter((a) => matches(a.search, q)) : []

  // ── Sort & Filter (the header button) and Edit Order, shared with the header ──
  const roomSort = search?.roomSort ?? "custom"
  const itemSort = search?.itemSort ?? "name"
  const cat = search?.cat ?? null
  const room = search?.room ?? null
  const editing = !!search?.editing
  const byItem: Record<ItemSort, (a: FixtureCard, b: FixtureCard) => number> = {
    name: (a, b) => a.name.localeCompare(b.name, "en-AU", { numeric: true }),
    recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  }
  const items = found.filter((i) => (!cat || i.category === cat) && (!room || groupOf(i) === room)).sort(byItem[itemSort])
  const cats = CATEGORIES.filter((k) => allItems.some((i) => i.category === k.id))
  const roomChoices = [
    ...rooms.filter((r) => allItems.some((i) => i.roomId === r.id)).map((r) => ({ id: r.id, name: r.name })),
    ...(allItems.some((i) => groupOf(i) === "portable") ? [{ id: "portable", name: "Portable" }] : []),
    ...(allItems.some((i) => groupOf(i) === "none") ? [{ id: "none", name: "No Room" }] : []),
  ]
  const filtered = !!cat || !!room

  // rooms arrive in the household's Custom Order; while moving them, the new order shows until the page catches up
  const [order, setOrder] = useState<string[] | null>(null)
  const [saving, startSave] = useTransition()
  const roomIds = order ? [...order.filter((id) => rooms.some((r) => r.id === id)), ...rooms.filter((r) => !order.includes(r.id)).map((r) => r.id)] : rooms.map((r) => r.id)
  const ordered = roomIds.map((id) => rooms.find((r) => r.id === id)!)
  const roomList = roomSort === "name" ? [...rooms].sort((a, b) => a.name.localeCompare(b.name, "en-AU", { numeric: true })) : ordered

  // grouped by room (Custom Order or A–Z); then portable items; items without a room last
  const groups = [
    ...roomList.map((r) => ({ id: r.id, name: r.name, list: items.filter((i) => i.roomId === r.id) })),
    { id: "portable", name: "Portable", list: items.filter((i) => !i.roomId && i.portable) },
    { id: "none", name: "No Room", list: items.filter((i) => !i.roomId && !i.portable) },
  ].filter((g) => g.list.length)

  /** Edit Order: moves a room group past the next room with items, and saves (floors and empty rooms keep their places). */
  const shownRooms = groups.filter((g) => g.id !== "portable" && g.id !== "none").map((g) => g.id)
  const move = (id: string, dir: -1 | 1) => {
    const other = shownRooms[shownRooms.indexOf(id) + dir]
    if (!other) return
    const next = [...roomIds]
    const a = next.indexOf(id)
    const b = next.indexOf(other)
    ;[next[a], next[b]] = [next[b], next[a]]
    setOrder(next)
    startSave(async () => {
      const r = await reorderRooms(next)
      if (!r.ok) {
        toast.error(r.error)
        setOrder(null)
      }
    })
  }

  return (
    <>
      {editing ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          Move rooms with the arrows. This order is shared with everyone and used wherever rooms are listed.
        </p>
      ) : filtered ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-muted-foreground">Showing</span>
          {cat ? <FilterChip label={category(cat).label} onClear={() => search?.setCat(null)} /> : null}
          {room ? <FilterChip label={roomChoices.find((r) => r.id === room)?.name ?? "Room"} onClear={() => search?.setRoom(null)} /> : null}
        </div>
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
          <h2 className="flex min-h-9 items-center justify-between gap-3">
            <span className="min-w-0 flex-1">{g.name}</span>
            {editing && shownRooms.includes(g.id) ? (
              <span className="flex flex-none gap-1">
                <Button variant="outline" size="icon-sm" disabled={shownRooms.indexOf(g.id) === 0} onClick={() => move(g.id, -1)} aria-label={`Move ${g.name} up`}>
                  <ArrowUp />
                </Button>
                <Button variant="outline" size="icon-sm" disabled={shownRooms.indexOf(g.id) === shownRooms.length - 1} onClick={() => move(g.id, 1)} aria-label={`Move ${g.name} down`}>
                  <ArrowDown />
                </Button>
              </span>
            ) : null}
          </h2>
          <div className="grid grid-cols-1 gap-3 desk:grid-cols-3">
            {g.list.map((f) => {
              const c = category(f.category)
              return (
                <div key={f.id} className="relative">
                <CardShell editing={editing} href={`/fixtures/${f.id}`}>
                  <div className={cn("flex items-center gap-3", canEdit && !editing && "pr-9")}>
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
                {canEdit && !editing ? (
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

      {search ? <SortFilterDrawer cats={cats.map((k) => ({ id: k.id, label: k.label }))} rooms={roomChoices} /> : null}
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

/** A filter that's on, shown above the list with an × to clear it. */
function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="flex min-h-9 items-center gap-1 rounded-full bg-sel-soft pr-1 pl-3 font-semibold">
      {label}
      <button type="button" onClick={onClear} aria-label={`Clear ${label}`} className="flex size-7 cursor-pointer items-center justify-center rounded-full hover:bg-black/10">
        <X className="size-3.5" />
      </button>
    </span>
  )
}

/** Sort & Filter (the header button): how rooms and items are ordered, and which category or room to show. */
function SortFilterDrawer({ cats, rooms }: { cats: { id: FixtureCategory; label: string }[]; rooms: { id: string; name: string }[] }) {
  const s = useFixturesSearch()!
  const chip = (on: boolean) =>
    cn("flex min-h-11 flex-none cursor-pointer items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap", on ? "bg-primary text-primary-foreground" : "border border-outline bg-surface hover:bg-surface2")
  return (
    <Drawer
      open={s.filtersOpen}
      onOpenChange={s.setFiltersOpen}
      title="Sort & Filter"
      footer={
        <>
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => {
              s.setCat(null)
              s.setRoom(null)
              s.setRoomSort("custom")
              s.setItemSort("name")
            }}
          >
            Reset
          </Button>
          <Button className="flex-1" onClick={() => s.setFiltersOpen(false)}>
            Done
          </Button>
        </>
      }
    >
      <Dropdown label="Rooms In" value={s.roomSort} onChange={(v) => s.setRoomSort(v as RoomSort)}>
        {ROOM_SORTS.map((x) => (
          <SelectItem key={x.id} value={x.id}>
            {x.label}
          </SelectItem>
        ))}
      </Dropdown>
      <Dropdown label="Items in Each Room" value={s.itemSort} onChange={(v) => s.setItemSort(v as ItemSort)}>
        {ITEM_SORTS.map((x) => (
          <SelectItem key={x.id} value={x.id}>
            {x.label}
          </SelectItem>
        ))}
      </Dropdown>
      {rooms.length > 1 ? (
        <Dropdown label="Room" value={s.room ?? "all"} onChange={(v) => s.setRoom(v === "all" ? null : v)}>
          <SelectItem value="all">All Rooms</SelectItem>
          {rooms.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.name}
            </SelectItem>
          ))}
        </Dropdown>
      ) : null}
      {cats.length > 1 ? (
        <div role="group" aria-label="Category" className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold text-muted-foreground">Category</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!s.cat} onClick={() => s.setCat(null)} className={chip(!s.cat)}>
              All
            </button>
            {cats.map((c) => (
              <button key={c.id} type="button" aria-pressed={s.cat === c.id} onClick={() => s.setCat(c.id)} className={chip(s.cat === c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </Drawer>
  )
}
