import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { FormEvent } from "react"
import { Logo } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"

export function LoginPage({ needsSetup }: { needsSetup: boolean }) {
  const queryClient = useQueryClient()
  const submit = useMutation({
    mutationFn: (fields: Record<string, FormDataEntryValue>) => api(needsSetup ? "/setup" : "/session", "POST", fields),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["session"] }),
  })

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit.mutate(Object.fromEntries(new FormData(event.currentTarget)))
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <Card className="w-full max-w-[360px]">
        <Logo />
        <h1 className="mt-5 text-[20px] font-bold">{needsSetup ? "Create the admin account" : "Log in"}</h1>
        {needsSetup && (
          <p className="mt-1 leading-relaxed text-muted-foreground">
            The setup code is printed in the terminal where the panel is running.
          </p>
        )}
        <form className="mt-5 flex flex-col gap-4" onSubmit={onSubmit}>
          {needsSetup && (
            <div>
              <Label htmlFor="code">Setup code</Label>
              <Input id="code" name="code" className="font-mono" autoComplete="off" required />
            </div>
          )}
          <div>
            <Label htmlFor="username">Username</Label>
            <Input id="username" name="username" autoComplete="username" required />
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={needsSetup ? "new-password" : "current-password"}
              minLength={needsSetup ? 10 : undefined}
              required
            />
          </div>
          {submit.error && (
            <p role="alert" className="text-destructive">
              {submit.error.message}
            </p>
          )}
          <Button type="submit" disabled={submit.isPending}>
            {needsSetup ? "Create account" : "Log in"}
          </Button>
        </form>
      </Card>
    </main>
  )
}
