import { Suspense } from "react"
import { AppShell } from "@/components/shell/app-shell"
import { TopBar, TopBarSkeleton } from "@/components/shell/top-bar"
import { ImageViewer } from "@/components/documents/image-viewer"

// The shell is static (prerendered); only the top bar and each page's content read the session.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
      top={
        <Suspense fallback={<TopBarSkeleton />}>
          <TopBar />
        </Suspense>
      }
    >
      {children}
      {/* photos open in a viewer box from any list (lib/documents openProps) */}
      <ImageViewer />
    </AppShell>
  )
}
