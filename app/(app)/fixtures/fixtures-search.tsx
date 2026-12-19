"use client"

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useSearchParams } from "next/navigation"
import { Archive, Check, ListOrdered, Search, SlidersHorizontal, X } from "lucide-react"
import type { FixtureCategory } from "@/generated/prisma/enums"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/shell/page-header"

export type RoomSort = "custom" | "name"
export type ItemSort = "name" | "recent"
export const ROOM_SORTS: { id: RoomSort; label: string }[] = [
  { id: "custom", label: "Custom Order" },
  { id: "name", label: "Name A–Z" },
]
export const ITEM_SORTS: { id: ItemSort; label: string }[] = [
  { id: "name", label: "Name A–Z" },
  { id: "recent", label: "Recently Added" },
]

/** A choice remembered on this device (localStorage), read without a server/browser mismatch. */
function useStored<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (v: T) => void] {
  const read = () => {
    try {
      const v = localStorage.getItem(key)
      return (allowed as readonly string[]).includes(v ?? "") ? (v as T) : fallback
    } catch {
      return fallback
    }
  }
  const subscribe = (on: () => void) => {
    window.addEventListener(key, on)
    window.addEventListener("storage", on)
    return () => {
      window.removeEventListener(key, on)
      window.removeEventListener("storage", on)
    }
  }
  const value = useSyncExternalStore(subscribe, read, () => fallback)
  const set = (v: T) => {
    try {
      localStorage.setItem(key, v)
    } catch {}
    window.dispatchEvent(new Event(key))
  }
  return [value, set]
}

type SearchState = {
  /** the search bar is showing (in place of the title and buttons) */
  open: boolean
  q: string
  /** also search archived items */
  archived: boolean
  setOpen: (open: boolean) => void
  setQ: (q: string) => void
  setArchived: (archived: boolean) => void
  /** Sort & Filter: room groups in your Custom Order or A–Z; items in each room A–Z or newest first */
  roomSort: RoomSort
  itemSort: ItemSort
  setRoomSort: (v: RoomSort) => void
  setItemSort: (v: ItemSort) => void
  /** only this category, and only this room group (a room id, "portable" or "none") */
  cat: FixtureCategory | null
  room: string | null
  setCat: (v: FixtureCategory | null) => void
  setRoom: (v: string | null) => void
  filtersOpen: boolean
  setFiltersOpen: (v: boolean) => void
  /** Edit Order: up/down arrows on the room headings */
  editing: boolean
  setEditing: (v: boolean) => void
}

const Ctx = createContext<SearchState | null>(null)
export const useFixturesSearch = () => useContext(Ctx)

/**
 * Search on the Fixtures page, shared by the header (the Search button and bar) and the list (which narrows to
 * matches). It runs in the browser as you type; the words are kept in the address (?q=, and &arch=1 for
 * archived) without reloading, so a refresh or coming Back keeps the search.
 */
export function FixturesSearch({ children }: { children: React.ReactNode }) {
  const params = useSearchParams()
  const [q, setQState] = useState(() => params.get("q") ?? "")
  const [archived, setArchivedState] = useState(() => params.get("arch") === "1")
  const [open, setOpenState] = useState(() => !!params.get("q"))

  const keep = (next: { q?: string; archived?: boolean }) => {
    const url = new URL(window.location.href)
    const nq = next.q ?? q
    const na = next.archived ?? archived
    if (nq) url.searchParams.set("q", nq)
    else url.searchParams.delete("q")
    if (na && nq) url.searchParams.set("arch", "1")
    else url.searchParams.delete("arch")
    window.history.replaceState(window.history.state, "", url)
  }
  const setQ = (v: string) => {
    setQState(v)
    keep({ q: v })
  }
  const setArchived = (v: boolean) => {
    setArchivedState(v)
    keep({ archived: v })
  }
  const setOpen = (v: boolean) => {
    setOpenState(v)
    if (!v) {
      // closing clears the search, so the full list is back
      setQState("")
      setArchivedState(false)
      keep({ q: "", archived: false })
    }
  }
  const [roomSort, setRoomSortStored] = useStored<RoomSort>("docket.fixtures.roomSort", ["custom", "name"], "custom")
  const [itemSort, setItemSort] = useStored<ItemSort>("docket.fixtures.itemSort", ["name", "recent"], "name")
  const [cat, setCatState] = useState<FixtureCategory | null>(null)
  const [room, setRoomState] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [editing, setEditingState] = useState(false)
  // moving rooms shows every room, in Custom Order
  const setEditing = (v: boolean) => {
    setEditingState(v)
    if (v) {
      setCatState(null)
      setRoomState(null)
      setRoomSortStored("custom")
      setOpen(false)
    }
  }
  const setRoomSort = (v: RoomSort) => {
    setRoomSortStored(v)
    if (v !== "custom") setEditingState(false)
  }
  const setCat = (v: FixtureCategory | null) => {
    setCatState(v)
    if (v) setEditingState(false)
  }
  const setRoom = (v: string | null) => {
    setRoomState(v)
    if (v) setEditingState(false)
  }
  return (
    <Ctx.Provider
      value={{
        open,
        q,
        archived,
        setOpen: (v) => {
          setOpen(v)
          if (v) setEditingState(false)
        },
        setQ,
        setArchived,
        roomSort,
        itemSort,
        setRoomSort,
        setItemSort,
        cat,
        room,
        setCat,
        setRoom,
        filtersOpen,
        setFiltersOpen,
        editing,
        setEditing,
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

/**
 * The Fixtures heading. Search (beside Insurance Report and Add Item) swaps the whole row for a full-width search
 * bar, with a toggle to include archived items; the X closes it and brings the title and buttons back.
 */
export function FixturesHeader({ title, actions, editOrder }: { title: string; actions: React.ReactNode; editOrder?: React.ReactNode }) {
  const s = useFixturesSearch()!
  const params = useSearchParams()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (s.open) input.current?.focus()
  }, [s.open])

  // Fixtures › Archived has its own list; no search there
  if (params.get("archived") === "1" || !s.open) {
    return (
      <PageHeader
        title={title}
        actions={
          <>
            {params.get("archived") === "1" ? null : (
              <>
                {/* first, so it coming and going (or switching to Done) doesn't move the other buttons */}
                {editOrder}
                <Button variant="outline" size="sm" className="max-desk:size-11 max-desk:px-0" onClick={() => s.setOpen(true)} title="Search">
                  <Search />
                  <span className="max-desk:sr-only">Search</span>
                </Button>
                <SortFilterButton />
              </>
            )}
            {actions}
          </>
        }
      />
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[1100px] pt-3 pb-5">
      <div role="search" className="flex min-h-11 w-full items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={input}
            type="search"
            value={s.q}
            onChange={(e) => s.setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") s.setOpen(false)
            }}
            placeholder="Search items, serials, rooms…"
            aria-label="Search items"
            enterKeyHint="search"
            className="h-11 w-full rounded-md border border-line bg-surface2 pr-3 pl-10 text-base text-ink outline-none placeholder:text-muted-foreground focus-visible:border-sel focus-visible:ring-2 focus-visible:ring-sel-soft [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={s.archived}
          onClick={() => s.setArchived(!s.archived)}
          title={s.archived ? "Including archived items" : "Include archived items"}
          className={cn("h-11 max-desk:w-11 max-desk:px-0", s.archived && "border-sel bg-sel-soft text-ink hover:bg-sel-soft")}
        >
          <Archive />
          <span className="max-desk:sr-only">Include Archived</span>
        </Button>
        <Button variant="outline" size="sm" className="size-11 px-0" onClick={() => s.setOpen(false)} aria-label="Close search" title="Close search">
          <X />
        </Button>
      </div>
    </div>
  )
}

/** Whether `haystack` (already lower-case) has every word of the search, in any order. */
export function matches(haystack: string, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return words.every((w) => haystack.includes(w))
}

/** Opens Sort & Filter; a dot shows while a filter is on. */
function SortFilterButton() {
  const s = useFixturesSearch()!
  const on = !!s.cat || !!s.room
  return (
    <Button variant="outline" size="sm" className="relative max-desk:size-11 max-desk:px-0" onClick={() => s.setFiltersOpen(true)} title="Sort and filter">
      <SlidersHorizontal />
      <span className="max-desk:sr-only">Sort &amp; Filter</span>
      {on ? <span aria-label="Filters on" className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-bg bg-sel" /> : null}
    </Button>
  )
}

/** Edit Order beside the header buttons (members): moves room groups up and down. Shown in Custom Order. */
export function EditOrderButton() {
  const s = useFixturesSearch()
  const params = useSearchParams()
  if (!s || s.open || s.roomSort !== "custom" || params.get("archived") === "1") return null
  return (
    <Button variant={s.editing ? "default" : "outline"} size="sm" className="max-desk:size-11 max-desk:px-0" onClick={() => s.setEditing(!s.editing)} title={s.editing ? "Done" : "Edit room order"}>
      {s.editing ? <Check /> : <ListOrdered />}
      {/* both labels take the same space, so switching to Done keeps the button the same width */}
      <span className="grid max-desk:sr-only">
        <span className={cn("col-start-1 row-start-1", s.editing && "invisible")}>Edit Order</span>
        <span className={cn("col-start-1 row-start-1", !s.editing && "invisible")}>Done</span>
      </span>
    </Button>
  )
}
