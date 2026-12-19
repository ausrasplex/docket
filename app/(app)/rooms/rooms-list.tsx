"use client"

import { useState, useSyncExternalStore, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronRight, ListOrdered, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SPACE_KINDS } from "@/lib/spaces"
import { reorderSpaces } from "./actions"
import { withoutAdd } from "@/components/shell/header-action"
import { RoomTile } from "@/components/rooms/room-tile"
import { plural } from "@/lib/format"
import type { SpaceKind } from "@/generated/prisma/enums"
import { SpaceDrawer, type SpaceDraft } from "./space-drawer"
import { SwatchGroup, type SwatchColour } from "@/components/finishes/swatch-group"

export type RoomCard = {
  id: string
  slug: string
  name: string
  kind: SpaceKind
  parentId: string | null
  /** when it was added (ISO), for Recently Added */
  createdAt: string
  fixtures: number
  finishes: number
  swatches: SwatchColour[]
  photo: string | null
}

type SortKey = "custom" | "name" | "items" | "recent"
const SORTS: { id: SortKey; label: string }[] = [
  { id: "custom", label: "Custom Order" },
  { id: "name", label: "Name A–Z" },
  { id: "items", label: "Most Items" },
  { id: "recent", label: "Recently Added" },
]
/** the last sort picked, per device */
const SORT_KEY = "docket.rooms.sort"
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

const BLANK: SpaceDraft = { name: "", kind: "ROOM", parentId: null, notes: "" }

export function RoomsList({ rooms, canEdit, openAdd }: { rooms: RoomCard[]; canEdit: boolean; openAdd: boolean }) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  const [open, setOpen] = useState(openAdd && canEdit)
  // Add Room (beside the title) links here with ?add=1: open the drawer, even if this page is already open
  const [lastAdd, setLastAdd] = useState(openAdd)
  if (openAdd !== lastAdd) {
    setLastAdd(openAdd)
    if (openAdd && canEdit) setOpen(true)
  }
  const onOpenChange = (o: boolean) => {
    setOpen(o)
    if (!o && openAdd) router.replace(withoutAdd(path, params), { scroll: false })
  }
  const floors = rooms.filter((r) => r.kind === "FLOOR")

  // ── sort, filter and Custom order ──
  // the sort you last picked, on this device (Custom until the page is in the browser)
  const sort = useSyncExternalStore(subscribeSort, readSort, () => "custom" as SortKey)
  const [type, setType] = useState<SpaceKind | null>(null)
  const [editing, setEditing] = useState(false)
  // the Custom order shown while moving rooms (saved after each move), until the page's own data catches up
  const [order, setOrder] = useState<string[] | null>(null)
  const [saving, start] = useTransition()
  const setSort = (v: SortKey) => {
    if (v !== "custom") setEditing(false)
    try {
      localStorage.setItem(SORT_KEY, v)
    } catch {}
    window.dispatchEvent(new Event(SORT_KEY))
  }
  // rooms arrive in Custom order (sortOrder); a room added meanwhile goes at the end, one removed drops out
  const ids = order
    ? [...order.filter((id) => rooms.some((r) => r.id === id)), ...rooms.filter((r) => !order.includes(r.id)).map((r) => r.id)]
    : rooms.map((r) => r.id)
  const pos = new Map(ids.map((id, i) => [id, i]))
  const by: Record<SortKey, (a: RoomCard, b: RoomCard) => number> = {
    custom: (a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0),
    name: (a, b) => a.name.localeCompare(b.name, "en-AU", { numeric: true }),
    items: (a, b) => b.fixtures - a.fixtures || a.name.localeCompare(b.name),
    recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  }
  const sorted = [...rooms].sort(by[sort])
  const shown = (r: RoomCard) => r.kind !== "FLOOR" && (!type || r.kind === type)
  const types = SPACE_KINDS.filter((k) => k.id !== "FLOOR" && rooms.some((r) => r.kind === k.id))

  // rooms on a floor are listed under it; everything else under "Rooms" (or "Not on a floor")
  const groups = [
    { id: null as string | null, slug: "", name: floors.length ? "Not on a floor" : "", rooms: sorted.filter((r) => shown(r) && !r.parentId) },
    ...sorted.filter((f) => f.kind === "FLOOR").map((f) => ({ id: f.id, slug: f.slug, name: f.name, rooms: sorted.filter((r) => shown(r) && r.parentId === f.id) })),
  ].filter((g) => g.rooms.length || (g.id && !type))

  /** Moves a room (within its floor) or a floor (among floors) one place up or down, and saves the order. */
  const move = (id: string, dir: -1 | 1) => {
    const me = rooms.find((r) => r.id === id)!
    const siblings = (me.kind === "FLOOR" ? rooms.filter((r) => r.kind === "FLOOR") : rooms.filter((r) => r.kind !== "FLOOR" && r.parentId === me.parentId))
      .map((r) => r.id)
      .sort((a, b) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0))
    const i = siblings.indexOf(id)
    const other = siblings[i + dir]
    if (!other) return
    const next = [...ids]
    const a = next.indexOf(id)
    const b = next.indexOf(other)
    ;[next[a], next[b]] = [next[b], next[a]]
    setOrder(next)
    start(async () => {
      const r = await reorderSpaces(next)
      if (!r.ok) {
        toast.error(r.error)
        setOrder(null)
      }
    })
  }
  const canMove = (id: string, dir: -1 | 1) => {
    const me = rooms.find((r) => r.id === id)!
    const siblings = (me.kind === "FLOOR" ? rooms.filter((r) => r.kind === "FLOOR") : rooms.filter((r) => r.kind !== "FLOOR" && r.parentId === me.parentId)).sort(by.custom)
    const i = siblings.findIndex((r) => r.id === id)
    return dir === -1 ? i > 0 : i < siblings.length - 1
  }
  const Arrows = ({ id, name }: { id: string; name: string }) => (
    <span className="flex flex-none gap-1">
      <Button variant="outline" size="icon-sm" disabled={!canMove(id, -1)} onClick={() => move(id, -1)} aria-label={`Move ${name} up`}>
        <ArrowUp />
      </Button>
      <Button variant="outline" size="icon-sm" disabled={!canMove(id, 1)} onClick={() => move(id, 1)} aria-label={`Move ${name} down`}>
        <ArrowDown />
      </Button>
    </span>
  )

  return (
    <>
      {rooms.length ? (
        <div className="flex flex-col gap-3 desk:flex-row desk:items-center">
          {types.length > 1 ? (
            <div role="group" aria-label="Filter by type" className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 desk:mx-0 desk:flex-wrap desk:px-0">
              {[{ id: null as SpaceKind | null, label: "All" }, ...types.map((k) => ({ id: k.id as SpaceKind | null, label: k.label }))].map((c) => (
                <button
                  key={c.id ?? "all"}
                  type="button"
                  aria-pressed={c.id === type}
                  onClick={() => setType(c.id)}
                  className={cn(
                    "flex min-h-11 flex-none cursor-pointer items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap",
                    c.id === type ? "bg-primary text-primary-foreground" : "border border-outline bg-surface hover:bg-surface2"
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="hidden flex-1 desk:block" />
          )}
          <div className="flex items-center gap-2">
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger aria-label="Sort rooms" className="h-11 min-w-0 flex-1 desk:w-52 desk:flex-none">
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
            {canEdit && sort === "custom" ? (
              <Button variant={editing ? "default" : "outline"} className="h-11 flex-none" onClick={() => setEditing((e) => !e)}>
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
          Move rooms with the arrows. This order is shared with everyone and used wherever rooms are listed.
        </p>
      ) : null}

      {groups.map((g) => (
        <section key={g.id ?? "none"} className="flex flex-col gap-3">
          {g.name ? (
            <h2 className="flex items-center justify-between gap-3">
              <span className="min-w-0 flex-1">{g.name}</span>
              {editing && g.id ? (
                <Arrows id={g.id} name={g.name} />
              ) : g.id ? (
                <Link href={`/rooms/${g.slug}`} className="text-[13px] font-semibold text-muted-foreground hover:text-ink">
                  Floor details
                </Link>
              ) : null}
            </h2>
          ) : null}
          <div className="grid grid-cols-1 gap-3 desk:grid-cols-3">
            {g.rooms.map((r) => {
              const body = (
                <>
                  <RoomTile kind={r.kind} src={r.photo} className="size-12" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-bold">{r.name}</span>
                    <span className="truncate text-xs font-medium text-muted-foreground">
                      {r.fixtures || r.finishes ? `${plural(r.fixtures, "fixture")} · ${plural(r.finishes, "finish", "finishes")}` : "Nothing added yet"}
                    </span>
                  </span>
                </>
              )
              // while moving rooms the cards don't open, so a stray tap doesn't leave the page
              return editing ? (
                <div key={r.id} className="flex items-center gap-3.5 rounded-3xl bg-surface p-4">
                  {body}
                  <Arrows id={r.id} name={r.name} />
                </div>
              ) : (
                <Link key={r.id} href={`/rooms/${r.slug}`} className="lift group flex items-center gap-3.5 rounded-3xl bg-surface p-4">
                  {body}
                  <SwatchGroup colours={r.swatches} />
                  <ChevronRight className="cardarrow size-5 text-muted-foreground" />
                </Link>
              )
            })}
            {g.id && !g.rooms.length ? <p className="text-sm text-muted-foreground">No rooms on this floor yet.</p> : null}
          </div>
        </section>
      ))}
      {type && !groups.length ? <p className="rounded-2xl bg-surface2 px-4 py-6 text-center text-sm font-medium text-muted-foreground">No rooms of that type.</p> : null}

      <SpaceDrawer open={open} onOpenChange={onOpenChange} initial={BLANK} floors={floors} />
    </>
  )
}
