"use client"

import { useCallback, useEffect, useState } from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, Share2, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

type Shown = { id: string; title: string }

/**
 * Photos open in this box over the page instead of a bare file tab: the picture, its title, and Download, Share
 * and Open in New Tab. Left/right (buttons, arrow keys or a swipe) step through the other photos on the page.
 *
 * Mounted once in the app layout; any link with `data-image-viewer` (lib/documents openProps) opens it.
 * Ctrl/⌘/Shift/middle-click still open the file in a new tab, as a normal link would.
 */
export function ImageViewer() {
  const [list, setList] = useState<Shown[]>([])
  const [at, setAt] = useState(-1)
  const [sharing, setSharing] = useState(false)
  const shown = at >= 0 ? list[at] : null

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[data-image-viewer]")
      if (!a) return
      e.preventDefault()
      // every photo on the page, in order, once each, so left/right can step through them
      const all: Shown[] = []
      for (const el of document.querySelectorAll<HTMLAnchorElement>("a[data-image-viewer]")) {
        const id = el.dataset.imageViewer!
        if (!all.some((x) => x.id === id)) all.push({ id, title: el.dataset.title ?? "Photo" })
      }
      setList(all)
      setAt(Math.max(0, all.findIndex((x) => x.id === a.dataset.imageViewer)))
    }
    document.addEventListener("click", onClick)
    return () => document.removeEventListener("click", onClick)
  }, [])

  const step = useCallback((d: number) => setAt((i) => (list.length ? (i + d + list.length) % list.length : i)), [list.length])

  const share = async () => {
    if (!shown) return
    setSharing(true)
    try {
      // share the photo itself where the device can (phones, Windows, macOS); the link only works for members
      const blob = await fetch(`/api/files/${shown.id}`).then((r) => {
        if (!r.ok) throw new Error()
        return r.blob()
      })
      const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg"
      const file = new File([blob], `${shown.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "photo"}.${ext}`, { type: blob.type })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: shown.title })
      else {
        await navigator.clipboard.writeText(new URL(`/api/files/${shown.id}`, location.origin).toString())
        toast("Link copied. It opens for members of this household.")
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Couldn't share that photo.")
    } finally {
      setSharing(false)
    }
  }

  // swipe left/right on phones
  const [touchX, setTouchX] = useState<number | null>(null)

  return (
    <DialogPrimitive.Root open={!!shown} onOpenChange={(o) => !o && setAt(-1)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/85 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0"
          onKeyDown={(e) => {
            if (list.length < 2) return
            if (e.key === "ArrowRight") step(1)
            else if (e.key === "ArrowLeft") step(-1)
          }}
          aria-describedby={undefined}
        >
          {shown ? (
            <>
              <div className="flex items-center gap-2 p-3 text-white">
                <DialogPrimitive.Title className="min-w-0 flex-1 truncate px-2 text-[15px] font-bold">
                  {shown.title}
                  {list.length > 1 ? (
                    <span className="ml-2 text-xs font-semibold text-white/60">
                      {at + 1} of {list.length}
                    </span>
                  ) : null}
                </DialogPrimitive.Title>
                <Button asChild variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white max-desk:size-11 max-desk:px-0">
                  <a href={`/api/files/${shown.id}?download=1`} download title="Download">
                    <Download />
                    <span className="max-desk:sr-only">Download</span>
                  </a>
                </Button>
                <Button variant="ghost" size="sm" onClick={share} disabled={sharing} className="text-white hover:bg-white/15 hover:text-white max-desk:size-11 max-desk:px-0" title="Share">
                  {sharing ? <Loader2 className="animate-spin" /> : <Share2 />}
                  <span className="max-desk:sr-only">Share</span>
                </Button>
                <Button asChild variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white max-desk:size-11 max-desk:px-0">
                  <a href={`/api/files/${shown.id}`} target="_blank" rel="noopener noreferrer" title="Open in new tab">
                    <ExternalLink />
                    <span className="max-desk:sr-only">Open in New Tab</span>
                  </a>
                </Button>
                <DialogPrimitive.Close asChild>
                  <Button variant="ghost" size="sm" className="size-11 px-0 text-white hover:bg-white/15 hover:text-white" aria-label="Close">
                    <X />
                  </Button>
                </DialogPrimitive.Close>
              </div>

              {/* tapping the dark space around the photo closes it */}
              <div
                className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-3"
                onClick={(e) => e.target === e.currentTarget && setAt(-1)}
                onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
                onTouchEnd={(e) => {
                  if (touchX == null || list.length < 2) return
                  const dx = e.changedTouches[0].clientX - touchX
                  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1)
                  setTouchX(null)
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked file; not for next/image */}
                <img key={shown.id} src={`/api/files/${shown.id}`} alt={shown.title} className="max-h-full max-w-full rounded-lg object-contain" />
                {list.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => step(-1)}
                      aria-label="Previous photo"
                      className="absolute top-1/2 left-3 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
                    >
                      <ChevronLeft className="size-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => step(1)}
                      aria-label="Next photo"
                      className="absolute top-1/2 right-3 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
                    >
                      <ChevronRight className="size-6" />
                    </button>
                  </>
                ) : null}
              </div>
            </>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
