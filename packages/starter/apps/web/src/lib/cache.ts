import type { QueryClient, QueryFilters } from '@tanstack/react-query'

export async function refreshQuery(queryClient: QueryClient, filter: QueryFilters): Promise<void> {
  // Invalidation alone reuses an in-flight first load. Cancel its older snapshot
  // too, so a read started before the write cannot hide the saved result.
  await queryClient.cancelQueries(filter)
  await queryClient.invalidateQueries(filter)
}

/** A list query cached under one key, whose items carry an id. */
interface ListCacheTarget<TItem extends { readonly id: string }> {
  readonly queryKey: readonly unknown[]
  readonly item: TItem
}

/**
 * Writes a mutation result into a cached list without a request: the item replaces the one with the same id, or
 * is appended. A read already in flight is cancelled first so its older snapshot cannot overwrite the write. When
 * nothing is cached yet (or the cancelled read was the first load), the list is fetched again instead.
 */
export async function upsertListItem<TItem extends { readonly id: string }>(
  queryClient: QueryClient,
  { queryKey, item }: ListCacheTarget<TItem>,
): Promise<void> {
  await queryClient.cancelQueries({ queryKey, exact: true })
  const cached = queryClient.getQueryData<readonly TItem[]>(queryKey)
  if (cached === undefined) {
    await queryClient.invalidateQueries({ queryKey, exact: true })
    return
  }
  const index = cached.findIndex((existing) => existing.id === item.id)
  const next = index === -1 ? [...cached, item] : cached.map((existing, i) => (i === index ? item : existing))
  queryClient.setQueryData<readonly TItem[]>(queryKey, next)
}
