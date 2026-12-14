import type * as React from "react"
import { cn } from "@/lib/utils"

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full border-collapse", className)} {...props} />
    </div>
  )
}

export function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return <th className={cn("caption px-3 pb-3 text-left whitespace-nowrap", className)} {...props} />
}

export function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return <td className={cn("border-t px-3 py-4 whitespace-nowrap", className)} {...props} />
}
