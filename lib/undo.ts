import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import type { JobStatus } from "@/generated/prisma/enums"
import { setMembers, sharedKind, shareFiled } from "@/lib/doc-sets"

type Tx = Prisma.TransactionClient

/** The kinds of record that archive (archivedAt) rather than delete. */
export type Archivable = "Fixture" | "Space" | "Finish" | "Job" | "Document" | "Expense"

/** A place a document is filed to (the same shape as documents/actions' Target). */
export type FiledTo = { type: "space" | "fixture" | "finish" | "job" | "expense"; id: string }

/**
 * How to reverse one line of Recent Activity, stored on the line itself. Adding something is undone by archiving
 * it (nothing is hard-deleted, so it can come back); archiving and restoring swap; filing takes the document off
 * again. Deletes have no undo.
 */
export type Undo =
  /** set these records' archivedAt: `archived` true archives them, false restores them */
  | { op: "archive"; entity: Archivable; ids: string[]; archived: boolean }
  /** put a job back to this status */
  | { op: "status"; id: string; status: JobStatus }
  /** take these documents off `remove` and file them back to `add` */
  | { op: "filing"; documentIds: string[]; remove: FiledTo[]; add: FiledTo[] }

/** Undo data for adding records: archive them. */
export const undoAdd = (entity: Archivable, ...ids: string[]): Undo => ({ op: "archive", entity, ids, archived: true })
/** Undo data for archiving (true) or restoring (false) records: the opposite. */
export const undoArchive = (entity: Archivable, archived: boolean, ...ids: string[]): Undo => ({ op: "archive", entity, ids, archived: !archived })

const linkData = (t: FiledTo) => ({ [`${t.type}Id`]: t.id }) as { spaceId?: string; fixtureId?: string; finishId?: string; jobId?: string; expenseId?: string }

async function setArchived(tx: Tx, householdId: string, entity: Archivable, ids: string[], archivedAt: Date | null) {
  const where = { id: { in: ids }, householdId }
  const data = { archivedAt }
  switch (entity) {
    case "Fixture":
      return (await tx.fixture.updateMany({ where, data })).count
    case "Space":
      return (await tx.space.updateMany({ where, data })).count
    case "Finish":
      return (await tx.finish.updateMany({ where, data })).count
    case "Job":
      return (await tx.job.updateMany({ where, data })).count
    case "Document":
      return (await tx.document.updateMany({ where, data })).count
    case "Expense":
      return (await tx.expense.updateMany({ where, data })).count
  }
}

/**
 * Reverses a change. Returns the undo for the reversal (so undoing an Undo redoes it), or an error when what it
 * changed is gone.
 */
export async function runUndo(tx: Tx, householdId: string, u: Undo): Promise<{ ok: true; redo: Undo } | { ok: false; error: string }> {
  if (u.op === "archive") {
    const n = await setArchived(tx, householdId, u.entity, u.ids, u.archived ? new Date() : null)
    if (!n) return { ok: false, error: "That's no longer here, so there's nothing to undo." }
    return { ok: true, redo: { ...u, archived: !u.archived } }
  }

  if (u.op === "status") {
    const job = await tx.job.findFirst({ where: { id: u.id, householdId }, select: { status: true } })
    if (!job) return { ok: false, error: "That job no longer exists." }
    await tx.job.update({ where: { id: u.id }, data: { status: u.status } })
    return { ok: true, redo: { op: "status", id: u.id, status: job.status } }
  }

  const docs = await tx.document.findMany({ where: { id: { in: u.documentIds }, householdId }, select: { id: true, kind: true } })
  if (!docs.length) return { ok: false, error: "Those documents no longer exist." }
  const ids = docs.map((d) => d.id)
  for (const t of u.remove) {
    if (t.type === "fixture") {
      // a shared document (a manual, a warranty) comes off every copy of the item, as in Edit Details
      const copies = await setMembers(t.id, tx)
      const shared = docs.filter((d) => sharedKind(d.kind)).map((d) => d.id)
      const own = ids.filter((id) => !shared.includes(id))
      if (shared.length) await tx.documentLink.deleteMany({ where: { documentId: { in: shared }, fixtureId: { in: copies } } })
      if (own.length) await tx.documentLink.deleteMany({ where: { documentId: { in: own }, fixtureId: t.id } })
    } else await tx.documentLink.deleteMany({ where: { documentId: { in: ids }, ...linkData(t) } })
  }
  if (u.add.length) {
    await tx.documentLink.createMany({ data: u.add.flatMap((t) => ids.map((documentId) => ({ documentId, ...linkData(t) }))), skipDuplicates: true })
  }
  await shareFiled(u.add.filter((t) => t.type === "fixture").map((t) => t.id), tx)
  return { ok: true, redo: { op: "filing", documentIds: ids, remove: u.add, add: u.remove } }
}
