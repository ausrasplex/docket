"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Archive, Search, X } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/shell/page-header"

type SearchState = {
  /** the search bar is showing (in place of the title and buttons) */
  open: boolean
  q: string
  /** also search archived items */
  archived: boolean
  setOpen: (open: boolean) => void
  setQ: (q: string) => void
  setArchived: (archived: boolean) => void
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
  return <Ctx.Provider value={{ open, q, archived, setOpen, setQ, setArchived }}>{children}</Ctx.Provider>
}

/**
 * The Fixtures heading. Search (beside Insurance Report and Add Item) swaps the whole row for a full-width search
 * bar, with a toggle to include archived items; the X closes it and brings the title and buttons back.
 */
export function FixturesHeader({ title, actions }: { title: string; actions: React.ReactNode }) {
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
              <Button variant="outline" size="sm" className="max-desk:size-11 max-desk:px-0" onClick={() => s.setOpen(true)} title="Search">
                <Search />
                <span className="max-desk:sr-only">Search</span>
              </Button>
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
