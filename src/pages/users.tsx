import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { FormEvent } from "react"
import type { User } from "@shared/types"
import { PageHeader } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableCell, TableHead } from "@/components/ui/table"
import { api, useUsers } from "@/lib/api"
import { capitalize } from "@/lib/utils"

export function UsersPage({ me }: { me: User }) {
  const users = useUsers()
  const queryClient = useQueryClient()
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["users"] })
  const add = useMutation({
    mutationFn: (fields: Record<string, FormDataEntryValue>) => api("/users", "POST", fields),
    onSuccess,
  })
  const remove = useMutation({ mutationFn: (id: number) => api(`/users/${id}`, "DELETE"), onSuccess })

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    add.mutate(Object.fromEntries(new FormData(form)), { onSuccess: () => form.reset() })
  }

  const problem = add.error ?? remove.error ?? users.error

  return (
    <>
      <PageHeader title="Users" subtitle="People who can log in and create servers." />
      <Card>
        <form className="flex flex-col gap-4 sm:flex-row sm:items-end" onSubmit={onSubmit}>
          <div className="flex-1">
            <Label htmlFor="username">Username</Label>
            <Input id="username" name="username" autoComplete="off" required />
          </div>
          <div className="flex-1">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
          </div>
          <Button type="submit" disabled={add.isPending}>
            Add user
          </Button>
        </form>
        {problem && (
          <p role="alert" className="mt-3 text-destructive">
            {problem.message}
          </p>
        )}
      </Card>
      <Card>
        <Table>
          <thead>
            <tr>
              <TableHead>Username</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </tr>
          </thead>
          <tbody>
            {users.data?.map((user) => (
              <tr key={user.id}>
                <TableCell className="font-bold">{user.username}</TableCell>
                <TableCell>{capitalize(user.role)}</TableCell>
                <TableCell className="text-right">
                  {user.id !== me.id && (
                    <Button
                      variant="destructive"
                      aria-label={`Remove ${user.username}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(user.id)}
                    >
                      Remove
                    </Button>
                  )}
                </TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  )
}
