import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { ServerList, Session, Software, User, Whitelist } from "@shared/types"

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "The panel is not responding.")
  return data as T
}

export const useSession = () =>
  useQuery({
    queryKey: ["session"],
    queryFn: () => api<Session>("/session"),
    // Keep trying while the panel is starting.
    refetchInterval: (query) => (query.state.status === "error" ? 2000 : false),
  })

export function useServers() {
  return useQuery({
    queryKey: ["servers"],
    queryFn: () => api<ServerList>("/servers"),
    refetchInterval: 3000,
  })
}

export const useVersions = (software: Software) =>
  useQuery({
    queryKey: ["versions", software],
    queryFn: () => api<string[]>(`/versions/${software}`),
    staleTime: 30 * 60_000,
  })

export const useWhitelist = (id: number, enabled: boolean) =>
  useQuery({
    queryKey: ["whitelist", id],
    queryFn: () => api<Whitelist>(`/servers/${id}/whitelist`),
    enabled,
  })

export const useUsers = () => useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users") })

export function useLogout() {
  const queryClient = useQueryClient()
  return async () => {
    await api("/session", "DELETE")
    queryClient.clear()
    // A full load drops every open console stream and cached page.
    window.location.assign("/")
  }
}
