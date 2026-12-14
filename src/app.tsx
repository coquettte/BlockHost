import { Navigate, Route, Routes } from "react-router-dom"
import { AppShell } from "@/components/app-shell"
import { useSession } from "@/lib/api"
import { CreateServerPage } from "@/pages/create-server"
import { LoginPage } from "@/pages/login"
import { ServerDetailPage } from "@/pages/server-detail"
import { ServersPage } from "@/pages/servers"
import { UsersPage } from "@/pages/users"

export function App() {
  const { data: session, error } = useSession()
  if (error && !session) return <p className="p-10 text-muted-foreground">The panel is not responding.</p>
  if (!session) return null
  if (!session.user) return <LoginPage needsSetup={session.needsSetup} />
  return (
    <AppShell user={session.user} mode={session.mode}>
      <Routes>
        <Route path="/" element={<ServersPage />} />
        <Route path="/create" element={<CreateServerPage />} />
        <Route path="/servers/:id" element={<ServerDetailPage />} />
        {session.user.role === "admin" && <Route path="/users" element={<UsersPage me={session.user} />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}
