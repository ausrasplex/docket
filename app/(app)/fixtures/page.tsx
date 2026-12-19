import { Suspense } from "react"
import Link from "next/link"
import { Archive, Lamp, Plus, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageBody, PageHeader } from "@/components/shell/page-header"
import { HeaderAction } from "@/components/shell/header-action"
import { MemberOnly } from "@/components/shell/member-only"
import { EmptyState } from "@/components/shell/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { db } from "@/lib/db"
import { requireHousehold } from "@/lib/dal"
import { category, warranty } from "@/lib/fixtures"
import { date, plural } from "@/lib/format"
import { atLeast } from "@/lib/roles"
import { FixturesList } from "./fixtures-list"
import { EditOrderButton, FixturesHeader, FixturesSearch } from "./fixtures-search"
import { ArchivedList } from "./archived-list"
import { comingUp } from "@/lib/coming-up"
import { itemPhotoSrc } from "@/components/fixtures/category-tile"

export const metadata = { title: "Fixtures · Docket" }

export default function FixturesPage({ searchParams }: PageProps<"/fixtures">) {
  const actions = (
    <>
      <Button asChild variant="outline" size="sm" className="max-desk:size-11 max-desk:px-0">
        <Link href="/exports/insurance" title="Insurance Report">
          <ShieldCheck />
          <span className="max-desk:sr-only">Insurance Report</span>
        </Link>
      </Button>
      <Suspense fallback={null}>
        <MemberOnly>
          <HeaderAction add="1" icon={<Plus />} label="Add Item" />
        </MemberOnly>
      </Suspense>
    </>
  )
  // Edit Order (members) sits after Search and Sort & Filter, before Insurance Report
  const editOrder = (
    <Suspense fallback={null}>
      <MemberOnly>
        <EditOrderButton />
      </MemberOnly>
    </Suspense>
  )
  const body = <Skeleton className="h-64 rounded-3xl" />
  return (
    // search reads the address (?q=), so it waits for it; until then, the plain header
    <Suspense
      fallback={
        <>
          <PageHeader title="Fixtures" actions={actions} />
          <PageBody>{body}</PageBody>
        </>
      }
    >
      <FixturesSearch>
        <FixturesHeader title="Fixtures" actions={actions} editOrder={editOrder} />
        <PageBody>
          <Suspense fallback={body}>
            <Fixtures searchParams={searchParams} />
          </Suspense>
        </PageBody>
      </FixturesSearch>
    </Suspense>
  )
}

async function Fixtures({ searchParams }: { searchParams: PageProps<"/fixtures">["searchParams"] }) {
  const sp = await searchParams
  const c = await requireHousehold()
  if (sp.archived === "1") return <Archived householdId={c.householdId} propertyId={c.property.id} canEdit={atLeast(c.role, "MEMBER")} userId={c.user.id} isAdmin={atLeast(c.role, "ADMIN")} />
  const now = new Date()
  const [items, rooms, brands, upcoming, archived] = await Promise.all([
    db.fixture.findMany({
      where: { householdId: c.householdId, propertyId: c.property.id, archivedAt: null, parentId: null },
      orderBy: { name: "asc" },
      include: {
        brand: { select: { name: true } },
        space: { select: { id: true, name: true } },
        cover: { select: { id: true, archivedAt: true } },
        parts: {
          where: { archivedAt: null },
          // name, model and serial, so search finds an item by its parts too
          select: { warrantyExpiresAt: true, name: true, model: true, serial: true, brand: { select: { name: true } }, _count: { select: { links: true } } },
        },
        // documents, and the items it Works With (either side of the pair; archived ones don't count)
        _count: { select: { links: true, worksWithA: { where: { b: { archivedAt: null } } }, worksWithB: { where: { a: { archivedAt: null } } } } },
        // the lowest and highest price recorded at any of its shops (lib/prices.ts)
        priceSources: { select: { checks: { select: { price: true } } } },
      },
    }),
    db.space.findMany({
      where: { householdId: c.householdId, propertyId: c.property.id, archivedAt: null, kind: { not: "FLOOR" } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    db.brand.findMany({ where: { householdId: c.householdId, archivedAt: null }, orderBy: { name: "asc" }, select: { name: true } }),
    comingUp(c.householdId, c.property.id, now),
    // archived items and parts: counted for the Archived link, and searched with Include Archived
    db.fixture.findMany({
      where: { householdId: c.householdId, propertyId: c.property.id, archivedAt: { not: null } },
      orderBy: { archivedAt: "desc" },
      select: {
        id: true,
        name: true,
        category: true,
        model: true,
        serial: true,
        notes: true,
        coverCropKey: true,
        cover: { select: { id: true, archivedAt: true } },
        brand: { select: { name: true } },
        space: { select: { name: true } },
        parent: { select: { name: true } },
      },
    }),
  ])
  const archivedCount = archived.length
  // the most urgent thing per item (services, rego), shown as a chip (warranties have their own)
  const dueByItem = new Map<string, { tone: "soon" | "overdue"; text: string }>()
  for (const u of upcoming) {
    if (u.what === "Warranty" || dueByItem.has(u.itemId)) continue
    dueByItem.set(u.itemId, { tone: u.due.tone as "soon" | "overdue", text: u.what === "Due Back" ? u.due.text : `${u.what}: ${u.due.text}` })
  }
  const canEdit = atLeast(c.role, "MEMBER")
  const presetRoom = typeof sp.room === "string" && rooms.some((r) => r.id === sp.room) ? sp.room : null

  return (
    <>
      <FixturesList
        canEdit={canEdit}
        openAdd={sp.add === "1"}
        presetRoom={presetRoom}
        rooms={rooms}
        brands={brands.map((b) => b.name)}
        items={items.map((f) => {
          // the soonest-ending warranty across the item and its parts is the one worth showing
          const ends = [f.warrantyExpiresAt, ...f.parts.map((p) => p.warrantyExpiresAt)].filter((d): d is Date => !!d && d >= now)
          const soonest = ends.sort((a, b) => a.getTime() - b.getTime())[0] ?? f.warrantyExpiresAt
          return {
            id: f.id,
            photo: itemPhotoSrc(f),
            due: dueByItem.get(f.id) ?? null,
            name: f.name,
            category: f.category,
            makeModel: [f.brand?.name, f.model].filter(Boolean).join(" "),
            room: f.space?.name ?? null,
            roomId: f.space?.id ?? null,
            portable: f.portable,
            createdAt: f.createdAt.toISOString(),
            parts: f.parts.length,
            serviceEnabled: f.serviceEnabled,
            lentTo: f.lentTo,
            worksWith: f._count.worksWithA + f._count.worksWithB,
            docs: f._count.links + f.parts.reduce((a, p) => a + p._count.links, 0),
            warranty: warranty(soonest, now),
            prices: f.pricesEnabled ? priceRange(f.priceSources.flatMap((s) => s.checks.map((k) => Number(k.price.toString())))) : null,
            search: haystack(
              f.name,
              f.brand?.name,
              f.model,
              f.serial,
              f.notes,
              category(f.category).label,
              f.space?.name,
              f.portable ? "Portable" : null,
              f.lentTo,
              ...f.parts.flatMap((p) => [p.name, p.brand?.name, p.model, p.serial])
            ),
          }
        })}
        archived={archived.map((f) => ({
          id: f.id,
          name: f.name,
          category: f.category,
          photo: itemPhotoSrc(f),
          detail: [[f.brand?.name, f.model].filter(Boolean).join(" "), f.space?.name, f.parent ? `Part of ${f.parent.name}` : null].filter(Boolean).join(" · ") || category(f.category).label,
          search: haystack(f.name, f.brand?.name, f.model, f.serial, f.notes, category(f.category).label, f.space?.name, f.parent?.name),
        }))}
      />
      {!items.length ? (
        <EmptyState
          icon={<Lamp className="size-6" />}
          title="No Items Yet"
          body="Add appliances, taps, lights and systems. Each can have parts (an air conditioner's indoor unit, outdoor unit and remote), with their own manuals and warranties."
        />
      ) : null}
      {archivedCount ? (
        <Link href="/fixtures?archived=1" className="flex items-center gap-1.5 self-center text-sm font-semibold text-muted-foreground hover:text-ink">
          <Archive className="size-4" />
          {plural(archivedCount, "archived item")}
        </Link>
      ) : null}
    </>
  )
}

/** Fixtures › Archived: archived items and parts, newest first, to restore. */
async function Archived({
  householdId,
  propertyId,
  canEdit,
  userId,
  isAdmin,
}: {
  householdId: string
  propertyId: string
  canEdit: boolean
  userId: string
  isAdmin: boolean
}) {
  const rows = await db.fixture.findMany({
    where: { householdId, propertyId, archivedAt: { not: null } },
    orderBy: { archivedAt: "desc" },
    select: {
      id: true,
      name: true,
      category: true,
      model: true,
      archivedAt: true,
      coverCropKey: true,
      cover: { select: { id: true, archivedAt: true } },
      brand: { select: { name: true } },
      space: { select: { name: true } },
      parent: { select: { id: true, name: true, archivedAt: true } },
      createdById: true,
      _count: { select: { parts: true } },
    },
  })
  return (
    <ArchivedList
      canEdit={canEdit}
      rows={rows.map((f) => ({
        id: f.id,
        name: f.name,
        category: f.category,
        photo: itemPhotoSrc(f),
        detail: [[f.brand?.name, f.model].filter(Boolean).join(" "), f.space?.name].filter(Boolean).join(" · "),
        archived: date(f.archivedAt),
        partOf: f.parent ? { id: f.parent.id, name: f.parent.name, archived: !!f.parent.archivedAt } : null,
        parts: f._count.parts,
        // deleting for good is for whoever added it, or an Admin/Owner (as with documents)
        canDelete: canEdit && (isAdmin || f.createdById === userId),
      }))}
    />
  )
}

const priceRange = (all: number[]) => (all.length ? { low: Math.min(...all), high: Math.max(...all) } : null)

/** What search looks in for one item, lower-case, from its non-empty parts. */
const haystack = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" ").toLowerCase()
