"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { undoActivity } from "@/app/(app)/activity-actions"

/** The Undo button on a Recent Activity line. */
export function UndoButton({ id }: { id: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await undoActivity(id)
          if (!r.ok) toast.error(r.error)
          else {
            toast("Undone")
            router.refresh()
          }
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Undo2 />}
      Undo
    </Button>
  )
}
