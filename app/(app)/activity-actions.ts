"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { requireHousehold } from "@/lib/dal"
import { runUndo, type Undo } from "@/lib/undo"

type Result = { ok: true } | { ok: false; error: string }

/**
 * Undo on a Recent Activity line: reverses the change, marks the line undone, and adds a line saying who undid
 * it. That new line can itself be undone, which redoes the change.
 */
export async function undoActivity(id: string): Promise<Result> {
  const c = await requireHousehold("MEMBER")
  const a = await db.activity.findFirst({ where: { id, householdId: c.householdId } })
  if (!a?.undo) return { ok: false, error: "That can't be undone." }
  if (a.undoneAt) return { ok: false, error: "That's already been undone." }

  const r = await db.$transaction(async (tx) => {
    // claim the line first, so two quick taps (or two people) can't undo it twice
    const claimed = await tx.activity.updateMany({ where: { id, undoneAt: null }, data: { undoneAt: new Date() } })
    if (!claimed.count) return { ok: false as const, error: "That's already been undone." }
    const done = await runUndo(tx, c.householdId, a.undo as Undo)
    if (!done.ok) throw new Error(done.error) // rolls the claim back
    await tx.activity.create({
      data: {
        householdId: c.householdId,
        userId: c.user.id,
        action: "undone",
        entityType: a.entityType,
        entityId: a.entityId,
        summary: `${c.user.name} undid: ${a.summary}`,
        undo: done.redo,
      },
    })
    return { ok: true as const }
  }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Couldn't undo that." }))

  // an undo can touch any page (rooms, items, paint, jobs, documents)
  revalidatePath("/", "layout")
  return r
}
