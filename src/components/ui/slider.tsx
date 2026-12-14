import { Slider as SliderPrimitive } from "radix-ui"
import type * as React from "react"
import { cn } from "@/lib/utils"

/** Single-value slider. `aria-label` goes on the thumb, which is what gets focus. */
export function Slider({
  className,
  "aria-label": label,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      className={cn("relative flex h-2 touch-none items-center select-none", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-2 grow cursor-pointer rounded-full bg-border before:absolute before:-inset-y-3 before:inset-x-0">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        className="block size-4 cursor-grab rounded-full border-2 border-card bg-primary focus-visible:outline-2 focus-visible:outline-offset-2"
      />
    </SliderPrimitive.Root>
  )
}
