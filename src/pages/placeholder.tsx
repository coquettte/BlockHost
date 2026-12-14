import { Card } from "@/components/ui/card"

export function NotBuilt({ title }: { title: string }) {
  return <Card className="text-muted-foreground">{title} is not built yet.</Card>
}
