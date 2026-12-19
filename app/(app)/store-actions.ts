"use server"

import { db } from "@/lib/db"
import { requireHousehold } from "@/lib/dal"

/**
 * The shops this household has bought from (Where Bought on items, paint and finishes), most used first,
 * for the suggestions under the Where Bought field.
 */
export async function knownStores(): Promise<string[]> {
  const c = await requireHousehold()
  const [items, finishes] = await Promise.all([
    db.fixture.groupBy({ by: ["store"], where: { householdId: c.householdId, store: { not: null } }, _count: true }),
    db.finish.groupBy({ by: ["store"], where: { householdId: c.householdId, store: { not: null } }, _count: true }),
  ])
  // the same shop typed in different case counts once, under its most used spelling
  const byKey = new Map<string, { name: string; n: number; best: number }>()
  for (const r of [...items, ...finishes]) {
    const name = r.store!.trim()
    if (!name) continue
    const k = name.toLowerCase()
    const e = byKey.get(k) ?? { name, n: 0, best: 0 }
    e.n += r._count
    // on a tie, the capitalised spelling ("Bunnings" over "bunnings")
    const caps = (s: string) => s.replace(/[^A-Z]/g, "").length
    if (r._count > e.best || (r._count === e.best && caps(name) > caps(e.name))) Object.assign(e, { name, best: r._count })
    byKey.set(k, e)
  }
  return [...byKey.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((e) => e.name)
}

/**
 * Colours/finishes or sizes already used on items (and, for sizes, on paint and finishes), most used first, for
 * the tag fields' suggestion chips. Each item's value holds several tags joined by commas ("Silver, Cream").
 */
export async function knownTags(field: "colour" | "size"): Promise<string[]> {
  const c = await requireHousehold()
  const [items, finishes] = await Promise.all([
    field === "colour"
      ? db.fixture.groupBy({ by: ["colour"], where: { householdId: c.householdId, colour: { not: null } }, _count: true })
      : db.fixture.groupBy({ by: ["size"], where: { householdId: c.householdId, size: { not: null } }, _count: true }),
    field === "size" ? db.finish.groupBy({ by: ["size"], where: { householdId: c.householdId, size: { not: null } }, _count: true }) : Promise.resolve([]),
  ])
  const byKey = new Map<string, { name: string; n: number }>()
  for (const r of [...items, ...finishes] as { colour?: string | null; size?: string | null; _count: number }[]) {
    for (const tag of splitTags(r[field] ?? "")) {
      const k = tag.toLowerCase()
      const e = byKey.get(k) ?? { name: tag, n: 0 }
      e.n += r._count
      byKey.set(k, e)
    }
  }
  return [...byKey.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((e) => e.name)
}

const splitTags = (v: string) => v.split(",").map((t) => t.trim()).filter(Boolean)
