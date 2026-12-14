import type * as React from "react"
import { cn } from "@/lib/utils"

export const fieldClasses =
  "min-h-11 w-full rounded-lg border border-input bg-background px-3 py-[11px] text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none disabled:opacity-50"

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(fieldClasses, className)} {...props} />
}
