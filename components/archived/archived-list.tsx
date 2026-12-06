"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArchiveRestore, ChevronLeft, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { deleteSpace, setSpaceArchived } from "@/app/(app)/rooms/actions"
import { deleteFinish, setFinishArchived } from "@/app/(app)/paint/actions"
import { deleteExpense, deleteJob, setExpenseArchived, setJobArchived } from "@/app/(app)/jobs/actions"
import { deleteDocument, setDocumentArchived } from "@/app/(app)/documents/actions"

type Result = { ok: true } | { ok: false; error: string }

/** What an archived row is, which decides its Restore and Delete. (Items have their own page.) */
export type ArchivedKind = "space" | "finish" | "job" | "expense" | "document"

const ACTIONS: Record<ArchivedKind, { restore: (id: string) => Promise<Result>; remove: (id: string) => Promise<Result> }> = {
  space: { restore: (id) => setSpaceArchived(id, false), remove: deleteSpace },
  finish: { restore: (id) => setFinishArchived(id, false), remove: deleteFinish },
  job: { restore: (id) => setJobArchived(id, false), remove: deleteJob },
  expense: { restore: (id) => setExpenseArchived(id, false), remove: deleteExpense },
  document: { restore: (id) => setDocumentArchived(id, false), remove: deleteDocument },
}

export type ArchivedItem = {
  kind: ArchivedKind
  id: string
  name: string
  /** its page, where it has one */
  href: string | null
  /** the picture or icon on the left */
  lead: React.ReactNode
  /** what else to show under the name ("Kitchen · Archived 3 Dec 2026") */
  detail: string
  /** what deleting it takes with it, and what stays (the confirm dialog's words) */
  deletes: string
  /** the person who added it, or an Admin/Owner (Admins only, for rooms) */
  canDelete: boolean
}

export type ArchivedSection = { title?: string; rows: ArchivedItem[]; empty: string }

/**
 * An Archived page (Rooms, Paint, Jobs, Documents), in the style of Fixtures › Archived: what was archived,
 * newest first, each with Restore, and Delete (for good, after asking) for things no longer needed at all.
 */
export function ArchivedList({ back, sections, canEdit }: { back: { href: string; label: string }; sections: ArchivedSection[]; canEdit: boolean }) {
  const [pending, start] = useTransition()
  const [deleting, setDeleting] = useState<ArchivedItem | null>(null)
  const restore = (r: ArchivedItem) =>
    start(async () => {
      const x = await ACTIONS[r.kind].restore(r.id)
      if (!x.ok) return void toast.error(x.error)
      toast(`${r.name} restored`)
    })

  return (
    <div className="flex flex-col gap-4">
      <Link href={back.href} className="flex items-center gap-1 self-start text-sm font-semibold text-muted-foreground hover:text-ink">
        <ChevronLeft className="size-4" />
        {back.label}
      </Link>
      {sections.map((s, i) => (
        <section key={s.title ?? i} className="flex flex-col gap-2">
          {s.title ? <h2 className="px-1 text-[13px] font-bold text-muted-foreground">{s.title}</h2> : null}
          {s.rows.length ? (
            <ul className="flex flex-col rounded-3xl bg-surface px-4">
              {s.rows.map((r) => (
                <li key={r.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
                  {r.lead}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    {r.href ? (
                      <Link href={r.href} className="truncate text-[15px] font-bold hover:underline">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="truncate text-[15px] font-bold">{r.name}</span>
                    )}
                    <span className="truncate text-xs font-medium text-muted-foreground">{r.detail}</span>
                  </span>
                  {canEdit ? (
                    <Button variant="outline" size="sm" disabled={pending} onClick={() => restore(r)} aria-label={`Restore ${r.name}`}>
                      <ArchiveRestore />
                      <span className="max-desk:sr-only">Restore</span>
                    </Button>
                  ) : null}
                  {r.canDelete ? (
                    <Button variant="destructive" size="sm" disabled={pending} onClick={() => setDeleting(r)} aria-label={`Delete ${r.name}`}>
                      <Trash2 />
                      <span className="max-desk:sr-only">Delete</span>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl bg-surface2 px-4 py-3 text-sm text-muted-foreground">{s.empty}</p>
          )}
        </section>
      ))}
      <DeleteDialog row={deleting} onOpenChange={(o) => !o && setDeleting(null)} />
    </div>
  )
}

function DeleteDialog({ row, onOpenChange }: { row: ArchivedItem | null; onOpenChange: (open: boolean) => void }) {
  const [pending, start] = useTransition()
  return (
    <AlertDialog open={!!row} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{row?.name}” for good?</AlertDialogTitle>
          <AlertDialogDescription>{row?.deletes} This can&apos;t be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive-solid"
            disabled={pending}
            onClick={(e) => {
              e.preventDefault() // keep the dialog open until it's done
              if (!row) return
              start(async () => {
                const x = await ACTIONS[row.kind].remove(row.id)
                onOpenChange(false)
                if (!x.ok) return void toast.error(x.error)
                toast(`${row.name} deleted`)
              })
            }}
          >
            <Trash2 />
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** A plain icon tile, for rows with no picture. */
export function IconTile({ children, swatch }: { children?: React.ReactNode; swatch?: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-10 flex-none items-center justify-center rounded-xl border border-line bg-surface2 text-muted-foreground [&_svg]:size-5"
      style={swatch ? { background: swatch } : undefined}
    >
      {children}
    </span>
  )
}
