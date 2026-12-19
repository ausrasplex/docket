"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { logActivity, requireHousehold } from "@/lib/dal"
import { undoAdd, undoArchive } from "@/lib/undo"
import type { SpaceKind } from "@/generated/prisma/enums"
import { uniqueRoomSlug } from "@/lib/slug"
import { atLeast } from "@/lib/roles"
import { removeStored } from "@/lib/storage"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const KINDS: SpaceKind[] = ["ROOM", "FLOOR", "EXTERIOR", "GARAGE", "WHOLE_HOUSE", "OTHER"]

export type SpaceInput = { name: string; kind: SpaceKind; parentId: string | null; notes: string }

async function checkParent(householdId: string, parentId: string | null, selfId?: string) {
  if (!parentId) return null
  if (parentId === selfId) return "A room can't be inside itself."
  const p = await db.space.findFirst({ where: { id: parentId, householdId, kind: "FLOOR", archivedAt: null } })
  return p ? null : "Pick a floor from the list."
}

export async function createSpace(input: SpaceInput): Promise<Result<{ id: string; slug: string }>> {
  const c = await requireHousehold("MEMBER")
  const name = input.name.trim()
  if (!name) return { ok: false, error: "Give it a name." }
  if (!KINDS.includes(input.kind)) return { ok: false, error: "Pick a type." }
  const parentId = input.kind === "FLOOR" ? null : input.parentId
  const bad = await checkParent(c.householdId, parentId)
  if (bad) return { ok: false, error: bad }
  const last = await db.space.aggregate({ where: { propertyId: c.property.id }, _max: { sortOrder: true } })
  const s = await db.space.create({
    data: {
      householdId: c.householdId,
      propertyId: c.property.id,
      name,
      slug: await uniqueRoomSlug(c.householdId, name),
      kind: input.kind,
      parentId,
      notes: input.notes.trim() || null,
      sortOrder: (last._max.sortOrder ?? 0) + 1,
    },
  })
  await logActivity(c, { action: "created", entityType: "Space", entityId: s.id, summary: `${c.user.name} added ${name}`, undo: undoAdd("Space", s.id) })
  revalidatePath("/rooms")
  return { ok: true, id: s.id, slug: s.slug }
}

/** Renaming a room changes its address too; the new slug comes back so the page can follow it. */
export async function updateSpace(id: string, input: SpaceInput): Promise<Result<{ slug: string }>> {
  const c = await requireHousehold("MEMBER")
  const s = await db.space.findFirst({ where: { id, householdId: c.householdId } })
  if (!s) return { ok: false, error: "That room no longer exists." }
  const name = input.name.trim()
  if (!name) return { ok: false, error: "Give it a name." }
  if (!KINDS.includes(input.kind)) return { ok: false, error: "Pick a type." }
  const parentId = input.kind === "FLOOR" ? null : input.parentId
  const bad = await checkParent(c.householdId, parentId, id)
  if (bad) return { ok: false, error: bad }
  const slug = name === s.name ? s.slug : await uniqueRoomSlug(c.householdId, name, id)
  await db.space.update({ where: { id }, data: { name, slug, kind: input.kind, parentId, notes: input.notes.trim() || null } })
  revalidatePath("/rooms", "layout")
  return { ok: true, slug }
}



/** Nothing is hard-deleted: archived rooms can be restored, and keep their history. */
export async function setSpaceArchived(id: string, archived: boolean): Promise<Result> {
  const c = await requireHousehold("MEMBER")
  const s = await db.space.findFirst({ where: { id, householdId: c.householdId } })
  if (!s) return { ok: false, error: "That room no longer exists." }
  await db.space.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } })
  await logActivity(c, { action: archived ? "archived" : "restored", entityType: "Space", entityId: id, summary: `${c.user.name} ${archived ? "archived" : "restored"} ${s.name}`, undo: undoArchive("Space", archived, id) })
  revalidatePath("/rooms", "layout")
  return { ok: true }
}

/**
 * Deletes an archived room for good, from Rooms › Archived. Its paint and finishes go with it (they belong to
 * the room); items in it stay, with no room; rooms inside it move up a level; jobs just lose it from their
 * rooms; documents filed to it stay in Documents. Rooms don't record who added them, so only an Admin/Owner can.
 */
export async function deleteSpace(id: string): Promise<Result> {
  const c = await requireHousehold("MEMBER")
  if (!atLeast(c.role, "ADMIN")) return { ok: false, error: "Only an admin can delete a room." }
  const s = await db.space.findFirst({ where: { id, householdId: c.householdId } })
  if (!s) return { ok: false, error: "That room no longer exists." }
  if (!s.archivedAt) return { ok: false, error: "Archive it first. Only archived rooms can be deleted." }
  await db.space.delete({ where: { id } })
  if (s.coverCropKey) await removeStored(s.coverCropKey).catch(() => {})
  await logActivity(c, { action: "deleted", entityType: "Space", entityId: id, summary: `${c.user.name} deleted ${s.name}` })
  revalidatePath("/", "layout")
  return { ok: true }
}

/**
 * Saves a new order for some rooms (the Fixtures page's Edit Order moves room groups). The rooms swap among the
 * places they already hold in the household's order, so floors and rooms not in `ids` stay where they are. It's
 * one order for the household: the Rooms page, the Fixtures room groups and room dropdowns all follow it.
 */
export async function reorderRooms(ids: string[]): Promise<Result> {
  const c = await requireHousehold("MEMBER")
  const all = await db.space.findMany({ where: { householdId: c.householdId, propertyId: c.property.id }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, sortOrder: true } })
  if (!ids.every((id) => all.some((s) => s.id === id)) || new Set(ids).size !== ids.length) return { ok: false, error: "Some of those rooms no longer exist. Refresh and try again." }
  // rooms that share a place (older rooms can all be 0) are numbered first, so swaps have distinct places to swap
  const place = new Map(all.map((s, i) => [s.id, i + 1]))
  const slots = ids.map((id) => place.get(id)!).sort((a, b) => a - b)
  ids.forEach((id, i) => place.set(id, slots[i]))
  await db.$transaction(all.filter((s) => s.sortOrder !== place.get(s.id)).map((s) => db.space.update({ where: { id: s.id }, data: { sortOrder: place.get(s.id)! } })))
  revalidatePath("/", "layout")
  return { ok: true }
}
