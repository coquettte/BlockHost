import type { ReactNode } from "react"
import { Link, useLocation } from "react-router-dom"
import type { Session, User } from "@shared/types"
import { Badge } from "@/components/ui/badge"
import { useLogout } from "@/lib/api"
import { cn } from "@/lib/utils"

const NAV = [
  { to: "/", label: "Servers" },
  { to: "/create", label: "Create server" },
  { to: "/users", label: "Users", adminOnly: true },
]

export function Logo() {
  return (
    <div className="flex items-center gap-2.5 text-[16px] font-bold">
      <span className="size-[22px] rounded-md bg-primary" aria-hidden />
      BlockHost
    </div>
  )
}

export function AppShell({ user, mode, children }: { user: User; mode: Session["mode"]; children: ReactNode }) {
  const { pathname } = useLocation()
  const logout = useLogout()
  const isActive = (to: string) => (to === "/" ? pathname === "/" || pathname.startsWith("/servers/") : pathname === to)

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="flex flex-none flex-col gap-1.5 border-b bg-sidebar px-3.5 py-5 lg:sticky lg:top-0 lg:h-screen lg:w-[230px] lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-2.5 pt-1.5 pb-[18px]">
          <Logo />
          {mode === "demo" && <Badge variant="warning">Demo</Badge>}
        </div>
        <nav className="flex flex-wrap gap-1.5 lg:flex-col">
          {NAV.filter((item) => !item.adminOnly || user.role === "admin").map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isActive(item.to) ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-2.5 font-medium whitespace-nowrap text-muted-foreground hover:text-foreground",
                isActive(item.to) && "bg-accent text-accent-foreground",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t px-3 pt-4 pb-2.5 font-medium text-muted-foreground lg:mt-auto">
          {user.username} &middot;{" "}
          <button type="button" className="hover:text-foreground" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-6 px-5 py-8 lg:px-10">{children}</main>
    </div>
  )
}

export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-3">{typeof title === "string" ? <PageTitle>{title}</PageTitle> : title}</div>
        {subtitle && <p className="mt-1 text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </header>
  )
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="text-[26px] font-bold">{children}</h1>
}
