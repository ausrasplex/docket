"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DateInput } from "@/components/ui/date-input"
import { Textarea } from "@/components/ui/textarea"
import { Drawer, FieldLabel } from "@/components/drawer"
import { money } from "@/lib/format"
import { BrandField, Section, StoreField, TagField } from "@/components/form-bits"
import { SelectItem, SelectSeparator } from "@/components/ui/select"
import { Dropdown } from "@/components/dropdown"
import { CATEGORIES } from "@/lib/fixtures"
import { createFixture, updateFixture, type FirstService, type FixtureInput } from "./actions"

const TONE = { a1: "bg-a1", a2: "bg-a2", a3: "bg-a3" } as const
// Radix Select can't hold an empty value, so "no room" and "portable" get their own
const NO_ROOM = "__none"
const PORTABLE = "__portable"

export const BLANK_FIXTURE: FixtureInput = {
  name: "",
  category: "APPLIANCE",
  spaceId: null,
  portable: false,
  brand: "",
  model: "",
  serial: "",
  productUrl: "",
  store: "",
  colour: "",
  size: "",
  purchasedAt: null,
  installedAt: null,
  warrantyExpiresAt: null,
  purchasePrice: "",
  replacementValue: "",
  includedInSale: false,
  serviceEnabled: false,
  partsEnabled: false,
  sparesEnabled: false,
  worksWithEnabled: false,
  pricesEnabled: false,
  replacementFromPrices: false,
  notes: "",
  registration: "",
  vin: "",
  registrationExpiresAt: null,
  odometer: "",
}

/**
 * Add or edit an item, or a part of one (`parent`). Parts skip the category and default to the
 * item's room; everything else (brand, model, serial, warranty) is per part.
 */
export function FixtureDrawer({
  open,
  onOpenChange,
  initial,
  editingId,
  parent,
  rooms,
  brands,
  tracked = null,
  partCount = 0,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  initial: FixtureInput
  editingId?: string
  parent?: { id: string; name: string }
  rooms: { id: string; name: string }[]
  brands: string[]
  /** the cheapest current price at the item's tracked shops, offered as its Replacement Cost */
  tracked?: number | null
  /** the item's parts: while it has any, Track Parts stays on */
  partCount?: number
}) {
  const router = useRouter()
  const [v, setV] = useState(initial)
  const blankService: FirstService = { everyMonths: "12", everyKm: "", lastDate: null, lastKm: "" }
  const [svc, setSvc] = useState<FirstService>(blankService)
  const [pending, start] = useTransition()
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setV(initial)
      setSvc(blankService)
    }
  }
  const setService = <K extends keyof FirstService>(k: K, val: FirstService[K]) => setSvc((p) => ({ ...p, [k]: val }))
  const set = <K extends keyof FixtureInput>(k: K, val: FixtureInput[K]) => setV((p) => ({ ...p, [k]: val }))
  const isPart = !!parent
  const what = isPart ? "Part" : "Item"

  const save = () =>
    start(async () => {
      // a new vehicle starts with its servicing
      const firstService = !editingId && !parent && v.category === "VEHICLE" ? svc : undefined
      const r = editingId ? await updateFixture(editingId, v) : await createFixture(v, parent?.id ?? null, firstService)
      if (!r.ok) return void toast.error(r.error)
      toast(editingId ? "Saved" : `${v.name.trim()} added`)
      onOpenChange(false)
      if (!editingId && !isPart && "id" in r) router.push(`/fixtures/${r.id}`)
    })

  /** Warranty end from the purchase (or install) date plus N years. */
  const plusYears = (n: number) => {
    const from = v.purchasedAt ?? v.installedAt
    if (!from) return toast("Add the purchase date first")
    const d = new Date(`${from}T00:00:00Z`)
    d.setUTCFullYear(d.getUTCFullYear() + n)
    set("warrantyExpiresAt", d.toISOString().slice(0, 10))
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={editingId ? `Edit ${what}` : isPart ? `Add Part to ${parent!.name}` : "Add Item"}
      description={
        editingId
          ? undefined
          : isPart
            ? "A piece with its own model, serial or manual: the outdoor unit, the remote, the GPU."
            : "An appliance, tap, light, system or anything else worth keeping records for."
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={pending || !v.name.trim()} onClick={save}>
            {editingId ? "Save" : `Add ${what}`}
          </Button>
        </>
      }
    >
      <FieldLabel label="Name">
        <Input
          value={v.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder={isPart ? "Outdoor unit" : "Split system air conditioner"}
          autoFocus
        />
      </FieldLabel>

      {!isPart ? (
        <Dropdown label="Category" value={v.category} onChange={(c) => set("category", c as FixtureInput["category"])}>
          {CATEGORIES.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              <span className={cn("flex size-6 items-center justify-center rounded-full text-on-a", TONE[c.tone])}>
                <c.icon className="size-3.5" />
              </span>
              {c.label}
            </SelectItem>
          ))}
        </Dropdown>
      ) : null}

      <Dropdown
        label={isPart ? "Room (if different from the item)" : "Room"}
        value={v.portable ? PORTABLE : (v.spaceId ?? NO_ROOM)}
        onChange={(r) =>
          setV((p) =>
            r === NO_ROOM
              ? { ...p, spaceId: null, portable: false }
              : r === PORTABLE
                ? // portable things are usually contents you'd take with you, so that box is unticked too (it can be ticked again)
                  p.portable
                  ? p
                  : { ...p, spaceId: null, portable: true, includedInSale: false }
                : { ...p, spaceId: r, portable: false }
          )
        }
      >
        <SelectItem value={NO_ROOM}>{isPart ? "Same as item" : "None"}</SelectItem>
        {isPart ? null : <SelectItem value={PORTABLE}>Portable</SelectItem>}
        {rooms.length ? <SelectSeparator /> : null}
        {rooms.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name}
          </SelectItem>
        ))}
      </Dropdown>

      <Section title="Make and Model" />
      <BrandField value={v.brand} onChange={(b) => set("brand", b)} brands={brands} />
      <div className="grid grid-cols-2 gap-3">
        <FieldLabel label="Model">
          <Input value={v.model} onChange={(e) => set("model", e.target.value)} placeholder="FTXM50WVMA" />
        </FieldLabel>
        <FieldLabel label="Serial">
          <Input value={v.serial} onChange={(e) => set("serial", e.target.value)} />
        </FieldLabel>
      </div>
      <FieldLabel label="Product Page (optional)" hint="This exact model on the maker's site. The brand's support site is set once on the brand.">
        <Input value={v.productUrl} onChange={(e) => set("productUrl", e.target.value)} placeholder="daikin.com.au/products/…" inputMode="url" />
      </FieldLabel>

      <TagField label="Colour / Finish" field="colour" value={v.colour} onChange={(x) => set("colour", x)} placeholder="Silver, brushed nickel" tone="t1" />
      <TagField label="Size" field="size" value={v.size} onChange={(x) => set("size", x)} placeholder="100mm wide, 8kW" tone="t3" />
      <StoreField value={v.store} onChange={(s) => set("store", s)} placeholder="Bunnings, Tradelink" />

      <Section title="Dates and Warranty" />
      <FieldLabel label="Bought">
        <DateInput value={v.purchasedAt ?? ""} onChange={(e) => set("purchasedAt", e.target.value || null)} />
      </FieldLabel>
      <FieldLabel label="Installed">
        <DateInput value={v.installedAt ?? ""} onChange={(e) => set("installedAt", e.target.value || null)} />
      </FieldLabel>
      <FieldLabel label="Warranty Ends">
        <DateInput value={v.warrantyExpiresAt ?? ""} onChange={(e) => set("warrantyExpiresAt", e.target.value || null)} />
      </FieldLabel>
      <div className="-mt-2 flex flex-wrap gap-2">
        {[1, 2, 5, 7].map((n) => (
          <Button key={n} type="button" variant="outline" size="xs" onClick={() => plusYears(n)}>
            +{n} year{n > 1 ? "s" : ""}
          </Button>
        ))}
      </div>

      {v.category === "VEHICLE" && !isPart ? (
        <>
          <Section title="Vehicle" />
          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label="Registration">
              <Input value={v.registration} onChange={(e) => set("registration", e.target.value)} placeholder="ABC123" autoCapitalize="characters" />
            </FieldLabel>
            <FieldLabel label="Rego Expires">
              <DateInput value={v.registrationExpiresAt ?? ""} onChange={(e) => set("registrationExpiresAt", e.target.value || null)} />
            </FieldLabel>
          </div>
          <FieldLabel label="VIN">
            <Input value={v.vin} onChange={(e) => set("vin", e.target.value)} autoCapitalize="characters" className="font-mono" />
          </FieldLabel>
          <FieldLabel label="Odometer (km)" hint="Updated automatically when you log a service with a reading.">
            <Input value={v.odometer} onChange={(e) => set("odometer", e.target.value)} inputMode="numeric" placeholder="84250" />
          </FieldLabel>
          {editingId ? null : (
            <>
              <Section title="Servicing" hint="Usually every year or so many kilometres, whichever comes first. The logbook says which." />
              <div className="grid grid-cols-2 gap-3">
                <FieldLabel label="Every (Months)">
                  <Input value={svc.everyMonths} onChange={(e) => setService("everyMonths", e.target.value)} inputMode="numeric" placeholder="12" />
                </FieldLabel>
                <FieldLabel label="Every (Km)">
                  <Input value={svc.everyKm} onChange={(e) => setService("everyKm", e.target.value)} inputMode="numeric" placeholder="15000" />
                </FieldLabel>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FieldLabel label="Last Serviced">
                  <DateInput value={svc.lastDate ?? ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setService("lastDate", e.target.value || null)} />
                </FieldLabel>
                <FieldLabel label="At (Km)">
                  <Input value={svc.lastKm} onChange={(e) => setService("lastKm", e.target.value)} inputMode="numeric" placeholder="Optional" />
                </FieldLabel>
              </div>
              <p className="-mt-2 text-xs font-medium text-muted-foreground">
                The next service counts down from the last one. Log each service as it&apos;s done and Docket also estimates when the kilometres will be reached.
              </p>
            </>
          )}
        </>
      ) : null}

      <Section title="Value" hint="Used by the insurance and sale exports." />
      <div className="grid grid-cols-2 gap-3">
        <FieldLabel label="Price Paid">
          <Input value={v.purchasePrice} onChange={(e) => set("purchasePrice", e.target.value)} inputMode="decimal" placeholder="$" />
        </FieldLabel>
        <FieldLabel label="Replacement Cost">
          <Input
            value={v.replacementFromPrices && tracked != null ? tracked.toFixed(2) : v.replacementValue}
            onChange={(e) => set("replacementValue", e.target.value)}
            disabled={v.replacementFromPrices && tracked != null}
            inputMode="decimal"
            placeholder="$"
          />
        </FieldLabel>
      </div>
      {tracked != null || v.replacementFromPrices ? (
        <label className="flex min-h-15 shrink-0 cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3">
          <input
            type="checkbox"
            checked={v.replacementFromPrices}
            onChange={(e) => {
              const on = e.target.checked
              setV((p) => ({ ...p, replacementFromPrices: on, ...(on && tracked != null ? { replacementValue: tracked.toFixed(2) } : {}) }))
            }}
            className="size-5 flex-none accent-[var(--sel)]"
          />
          <span className="flex flex-col gap-0.5">
            <b className="text-sm">Use the Tracked Shop Price</b>
            <span className="text-xs text-muted-foreground">
              {tracked != null
                ? `Replacement Cost follows the cheapest current price at this item's shops (now ${money(tracked, true)}), updated after each check.`
                : "No shop has a price at the moment, so the value above is kept until one does."}
            </span>
          </span>
        </label>
      ) : null}
      <label className="flex min-h-15 shrink-0 cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3">
        <input type="checkbox" checked={v.includedInSale} onChange={(e) => set("includedInSale", e.target.checked)} className="size-5 flex-none accent-[var(--sel)]" />
        <span className="flex flex-col gap-0.5">
          <b className="text-sm">Stays With the House</b>
          <span className="text-xs text-muted-foreground">Fixed in place, so it&apos;s included if you sell. Untick for things you&apos;d take with you.</span>
        </span>
      </label>

      {!isPart ? (
        <label className="flex min-h-15 shrink-0 cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3">
          <input type="checkbox" checked={v.serviceEnabled} onChange={(e) => setV((p) => ({ ...p, serviceEnabled: e.target.checked }))} className="size-5 flex-none accent-[var(--sel)]" />
          <span className="flex flex-col gap-0.5">
            <b className="text-sm">Track Servicing</b>
            <span className="text-xs text-muted-foreground">Shows the Service section, for regular care like an annual service. Untick for things that never need it.</span>
          </span>
        </label>
      ) : null}

      {!isPart ? (
        <label className={cn("flex min-h-15 shrink-0 items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3", partCount ? "cursor-not-allowed" : "cursor-pointer")}>
          <input
            type="checkbox"
            checked={v.partsEnabled || partCount > 0}
            disabled={partCount > 0}
            onChange={(e) => setV((p) => ({ ...p, partsEnabled: e.target.checked }))}
            className="size-5 flex-none accent-[var(--sel)] disabled:opacity-60"
          />
          <span className="flex flex-col gap-0.5">
            <b className="text-sm">Track Parts</b>
            <span className="text-xs text-muted-foreground">
              {partCount
                ? `Stays on while it has ${partCount === 1 ? "a part" : `${partCount} parts`}. Archive them first to turn this off.`
                : "Shows the Parts section, for pieces with their own model, serial or manual, like an outdoor unit or remote."}
            </span>
          </span>
        </label>
      ) : null}

      {!isPart ? (
        <label className="flex min-h-15 shrink-0 cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3">
          <input type="checkbox" checked={v.sparesEnabled} onChange={(e) => setV((p) => ({ ...p, sparesEnabled: e.target.checked }))} className="size-5 flex-none accent-[var(--sel)]" />
          <span className="flex flex-col gap-0.5">
            <b className="text-sm">Track Spares</b>
            <span className="text-xs text-muted-foreground">Shows the Spares and Consumables section, for filters, bulbs, bags or batteries it gets through.</span>
          </span>
        </label>
      ) : null}

      {!isPart ? (
        <label className="flex min-h-15 shrink-0 cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3">
          <input type="checkbox" checked={v.worksWithEnabled} onChange={(e) => setV((p) => ({ ...p, worksWithEnabled: e.target.checked }))} className="size-5 flex-none accent-[var(--sel)]" />
          <span className="flex flex-col gap-0.5">
            <b className="text-sm">Track Works With</b>
            <span className="text-xs text-muted-foreground">Shows the Works With section, for separate items it&apos;s used with, like a battery shared by cordless tools.</span>
          </span>
        </label>
      ) : null}

      <label className="flex min-h-15 shrink-0 cursor-pointer items-center gap-3 rounded-xl bg-surface2 px-3.5 py-3">
        <input type="checkbox" checked={v.pricesEnabled} onChange={(e) => setV((p) => ({ ...p, pricesEnabled: e.target.checked }))} className="size-5 flex-none accent-[var(--sel)]" />
        <span className="flex flex-col gap-0.5">
          <b className="text-sm">Track Prices</b>
          <span className="text-xs text-muted-foreground">Shows the Prices section and checks its shops for price changes. Turning it off pauses the checks; shops and price history are kept.</span>
        </span>
      </label>

      <FieldLabel label="Notes (optional)">
        <Textarea value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Filter sizes, settings, quirks" />
      </FieldLabel>
    </Drawer>
  )
}
