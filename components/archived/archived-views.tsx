import Link from "next/link"
import { Archive, Hammer, Paintbrush, Receipt } from "lucide-react"
import { db } from "@/lib/db"
import { date, money, plural } from "@/lib/format"
import { colourTitle, surfaceLabel } from "@/lib/finishes"
import { docHref, docKind, LINK_ICON } from "@/lib/documents"
import { docPlaces, PLACE_SELECT } from "@/lib/doc-place"
import { RoomTile, roomPhotoSrc } from "@/components/rooms/room-tile"
import { ArchivedList, IconTile, type ArchivedItem } from "./archived-list"

/** Who's looking: the household, and what they may do. */
type Viewer = { householdId: string; propertyId: string; userId: string; canEdit: boolean; isAdmin: boolean }

/** The "3 archived rooms" link under a list, to its Archived page; nothing when none are archived. */
export function ArchivedLink({ href, label }: { href: string; label: string | null }) {
  if (!label) return null
  return (
    <Link href={href} className="flex items-center gap-1.5 self-center text-sm font-semibold text-muted-foreground hover:text-ink">
      <Archive className="size-4" />
      {label}
    </Link>
  )
}

const archivedOn = (d: Date | null) => `Archived ${date(d)}`
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ")
const mayDelete = (v: Viewer, createdById: string | null) => v.canEdit && (v.isAdmin || createdById === v.userId)

// ───────── Rooms ─────────

export const archivedRoomCount = (v: Pick<Viewer, "householdId" | "propertyId">) =>
  db.space.count({ where: { householdId: v.householdId, propertyId: v.propertyId, archivedAt: { not: null } } })

/** Rooms › Archived. */
export async function ArchivedRooms(v: Viewer) {
  const rooms = await db.space.findMany({
    where: { householdId: v.householdId, propertyId: v.propertyId, archivedAt: { not: null } },
    orderBy: { archivedAt: "desc" },
    include: {
      cover: { select: { id: true, archivedAt: true } },
      parent: { select: { name: true, archivedAt: true } },
      _count: { select: { finishes: true, fixtures: { where: { archivedAt: null } } } },
    },
  })
  const rows: ArchivedItem[] = rooms.map((s) => ({
    kind: "space",
    id: s.id,
    name: s.name,
    href: `/rooms/${s.slug}`,
    lead: <RoomTile kind={s.kind} src={roomPhotoSrc(s)} className="size-10 rounded-xl" />,
    detail: join(
      s.parent ? `In ${s.parent.name}${s.parent.archivedAt ? " (also archived)" : ""}` : null,
      s._count.fixtures ? plural(s._count.fixtures, "item") : null,
      archivedOn(s.archivedAt)
    ),
    deletes: [
      s._count.finishes ? `Its ${plural(s._count.finishes, "paint or finish", "paints and finishes")} will be deleted too.` : "",
      s._count.fixtures ? `${s._count.fixtures === 1 ? "The item in it stays" : `The ${s._count.fixtures} items in it stay`}, with no room set.` : "",
      "Rooms inside it move up a level, jobs just lose it from their rooms, and documents filed to it stay in Documents.",
    ]
      .filter(Boolean)
      .join(" "),
    canDelete: v.canEdit && v.isAdmin,
  }))
  return (
    <ArchivedList
      back={{ href: "/rooms", label: "Back to Rooms" }}
      canEdit={v.canEdit}
      sections={[{ rows, empty: "Nothing archived. Archived rooms appear here, ready to restore." }]}
    />
  )
}

// ───────── Paint ─────────

export const archivedPaintCount = (v: Pick<Viewer, "householdId" | "propertyId">) =>
  db.finish.count({ where: { householdId: v.householdId, archivedAt: { not: null }, space: { propertyId: v.propertyId } } })

/** Paint › Archived. */
export async function ArchivedPaint(v: Viewer) {
  const finishes = await db.finish.findMany({
    where: { householdId: v.householdId, archivedAt: { not: null }, space: { propertyId: v.propertyId } },
    orderBy: { archivedAt: "desc" },
    include: { space: { select: { name: true, archivedAt: true } }, brand: { select: { name: true } } },
  })
  const rows: ArchivedItem[] = finishes.map((f) => ({
    kind: "finish",
    id: f.id,
    name: colourTitle(f),
    href: `/paint/${f.id}`,
    lead: <IconTile swatch={f.hex}>{f.hex ? null : <Paintbrush />}</IconTile>,
    detail: join(
      f.brand?.name,
      `${f.space.name}${f.space.archivedAt ? " (also archived)" : ""}, ${surfaceLabel(f.surface).toLowerCase()}`,
      archivedOn(f.archivedAt)
    ),
    deletes: "Documents filed to it stay in Documents.",
    canDelete: mayDelete(v, f.createdById),
  }))
  return (
    <ArchivedList
      back={{ href: "/paint", label: "Back to Paint" }}
      canEdit={v.canEdit}
      sections={[{ rows, empty: "Nothing archived. Archived paint and finishes appear here, ready to restore." }]}
    />
  )
}

// ───────── Jobs and costs ─────────

export async function archivedJobCounts(v: Pick<Viewer, "householdId" | "propertyId">) {
  const [jobs, costs] = await Promise.all([
    db.job.count({ where: { householdId: v.householdId, propertyId: v.propertyId, archivedAt: { not: null } } }),
    db.expense.count({ where: { householdId: v.householdId, archivedAt: { not: null } } }),
  ])
  return [jobs ? plural(jobs, "archived job") : null, costs ? plural(costs, "archived cost") : null].filter(Boolean).join(" · ") || null
}

/** Jobs › Archived: archived jobs, then archived costs. */
export async function ArchivedJobs(v: Viewer) {
  const [jobs, costs] = await Promise.all([
    db.job.findMany({
      where: { householdId: v.householdId, propertyId: v.propertyId, archivedAt: { not: null } },
      orderBy: { archivedAt: "desc" },
      include: { _count: { select: { expenses: true } }, spaces: { include: { space: { select: { name: true } } } } },
    }),
    db.expense.findMany({
      where: { householdId: v.householdId, archivedAt: { not: null } },
      orderBy: { archivedAt: "desc" },
      include: { job: { select: { id: true, title: true, archivedAt: true } } },
    }),
  ])
  const jobRows: ArchivedItem[] = jobs.map((j) => ({
    kind: "job",
    id: j.id,
    name: j.title,
    href: `/jobs/${j.id}`,
    lead: (
      <IconTile>
        <Hammer />
      </IconTile>
    ),
    detail: join(j.spaces.map((s) => s.space.name).join(", "), j.finishedAt ? date(j.finishedAt) : null, archivedOn(j.archivedAt)),
    deletes: `${j._count.expenses ? `${j._count.expenses === 1 ? "Its cost stays, as a cost" : `Its ${j._count.expenses} costs stay, as costs`} with no job. ` : ""}Paint it applied, and documents filed to it, stay.`,
    canDelete: mayDelete(v, j.createdById),
  }))
  const costRows: ArchivedItem[] = costs.map((e) => ({
    kind: "expense",
    id: e.id,
    name: `${money(e.amount, true)}${e.description ? ` · ${e.description}` : e.vendor ? ` · ${e.vendor}` : ""}`,
    href: e.job && !e.job.archivedAt ? `/jobs/${e.job.id}` : null,
    lead: (
      <IconTile>
        <Receipt />
      </IconTile>
    ),
    detail: join(date(e.date), e.job ? `${e.job.title}${e.job.archivedAt ? " (also archived)" : ""}` : null, archivedOn(e.archivedAt)),
    deletes: "Receipts filed to it stay in Documents, and a service it paid for keeps its record.",
    canDelete: mayDelete(v, e.createdById),
  }))
  return (
    <ArchivedList
      back={{ href: "/jobs", label: "Back to Jobs" }}
      canEdit={v.canEdit}
      sections={[
        { title: "Jobs", rows: jobRows, empty: "No archived jobs." },
        { title: "Costs", rows: costRows, empty: "No archived costs." },
      ]}
    />
  )
}

// ───────── Documents ─────────

export const archivedDocumentCount = (v: Pick<Viewer, "householdId">) => db.document.count({ where: { householdId: v.householdId, archivedAt: { not: null } } })

/** Documents › Archived. */
export async function ArchivedDocuments(v: Viewer) {
  const docs = await db.document.findMany({
    where: { householdId: v.householdId, archivedAt: { not: null } },
    orderBy: { archivedAt: "desc" },
    take: 500,
    include: { links: { take: 2, select: PLACE_SELECT } },
  })
  const rows: ArchivedItem[] = docs.map((d) => {
    const Icon = d.url ? LINK_ICON : docKind(d.kind).icon
    return {
      kind: "document",
      id: d.id,
      name: d.title,
      href: docHref(d),
      lead: d.thumbnailKey ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked file; not for next/image
        <img src={`/api/files/${d.id}?v=thumb`} alt="" className="size-10 flex-none rounded-xl object-cover" loading="lazy" />
      ) : (
        <IconTile>
          <Icon />
        </IconTile>
      ),
      detail: join(docPlaces(d.links), docKind(d.kind).label, archivedOn(d.archivedAt)),
      deletes: d.url
        ? "It comes off everywhere it was filed."
        : "The file is removed from storage and it comes off everywhere it was filed. A room or item using it as its photo goes back to its icon.",
      canDelete: mayDelete(v, d.createdById),
    }
  })
  return (
    <ArchivedList
      back={{ href: "/documents", label: "Back to Documents" }}
      canEdit={v.canEdit}
      sections={[{ rows, empty: "Nothing archived. Archived documents appear here, ready to restore." }]}
    />
  )
}
