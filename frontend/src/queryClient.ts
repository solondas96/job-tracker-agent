import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from './api/client'

export function makeQueryClient(): QueryClient {
  // An expired session anywhere brings back the sign-in screen.
  const onError = (error: Error) => {
    if (error instanceof ApiError && error.status === 401) client.setQueryData(['session'], { signed_in: false })
  }
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  })
  return client
}
