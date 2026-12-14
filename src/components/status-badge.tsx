import type { ServerStatus } from "@shared/types"
import { Badge, type BadgeVariant } from "@/components/ui/badge"

const STATUS: Record<ServerStatus, { label: string; variant: BadgeVariant }> = {
  running: { label: "Running", variant: "success" },
  stopped: { label: "Stopped", variant: "neutral" },
  installing: { label: "Installing", variant: "warning" },
  error: { label: "Failed", variant: "destructive" },
  unknown: { label: "Unknown", variant: "neutral" },
}

export function StatusBadge({ status }: { status: ServerStatus }) {
  const { label, variant } = STATUS[status]
  return <Badge variant={variant}>{label}</Badge>
}
