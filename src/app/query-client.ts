import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { registerListingMutations } from "../offline/listing-queue";

export function createQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        // 4xx will not change by retrying; network and 5xx get two more tries.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
        refetchOnWindowFocus: false,
        // The default "online" already pauses a query while offline instead of failing it; the persisted cache fills it in.
        gcTime: 24 * 60 * 60 * 1000, // a restored cache is only useful if it is not garbage-collected before it is shown
      },
    },
  });
  // Create/edit listing run as persisted, pausable mutations (the offline queue). Must exist before a persisted queue is restored.
  registerListingMutations(client);
  return client;
}
