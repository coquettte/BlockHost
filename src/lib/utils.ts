import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Bytes as gigabytes with at most one decimal, without the unit. */
export const gb = (bytes: number) => String(Math.round((bytes / 1024 ** 3) * 10) / 10)

export function formatUptime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days > 0) return `${days}d ${hours % 24}h`
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  return minutes > 0 ? `${minutes}m` : "under a minute"
}
