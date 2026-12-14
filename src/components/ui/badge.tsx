import { cva, type VariantProps } from "class-variance-authority"
import type * as React from "react"
import { cn } from "@/lib/utils"

const badgeVariants = cva("inline-block rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap", {
  variants: {
    variant: {
      success: "bg-primary-muted text-primary",
      neutral: "bg-muted text-muted-foreground",
      warning: "bg-warning-muted text-warning",
      destructive: "bg-destructive-muted text-destructive",
    },
  },
  defaultVariants: { variant: "neutral" },
})

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

export function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
