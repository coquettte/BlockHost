import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import type * as React from "react"
import { cn } from "@/lib/utils"

export function ToggleGroup({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return <ToggleGroupPrimitive.Root className={cn("flex flex-wrap gap-1", className)} {...props} />
}

export function ToggleGroupItem({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        "rounded-lg border border-input px-4 py-2.5 font-semibold text-chip-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=on]:border-primary data-[state=on]:bg-primary-subtle data-[state=on]:text-primary",
        className,
      )}
      {...props}
    />
  )
}
