import { useEffect, useRef, useState } from "react";
import { IsRestoringProvider, QueryClientProvider, onlineManager, focusManager, type QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSubscribe } from "@tanstack/react-query-persist-client";
import { session } from "../auth/session";
import { resumeQueue } from "./listing-queue";
import type { Persistence } from "./persistence";
import { problems } from "./problems";

interface Props {
  client: QueryClient;
  persistence: Persistence;
  children: React.ReactNode;
}

async function restore(client: QueryClient, persistence: Persistence): Promise<void> {
  const { cache, queue } = persistence;
  // Independent stores: a bad read cache must not cost the user their unsent listings (nor the other way round).
  await Promise.allSettled([
    persistQueryClientRestore({ queryClient: client, persister: cache.persister, maxAge: cache.maxAge, buster: cache.buster }),
    persistQueryClientRestore({ queryClient: client, persister: queue.persister, maxAge: queue.maxAge, buster: queue.buster }),
    problems.load(),
  ]);
}

/**
 * QueryClientProvider plus persistence: restores the 24 h read cache and the offline queue from IndexedDB
 * (queries wait for it, so a cold start offline shows what you last saw), then keeps both saved and
 * resumes the queue on reconnect, when the tab is visible again, and after login.
 * (PersistQueryClientProvider only takes one persister; the read cache and the queue need two.)
 */
export function AppProviders({ client, persistence, children }: Props) {
  const [restoring, setRestoring] = useState(true);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice; hydrating twice would duplicate queued mutations
    started.current = true;
    // TanStack starts from "online"; navigator.onLine says what the browser knows right now.
    onlineManager.setOnline(navigator.onLine);
    void restore(client, persistence).finally(() => setRestoring(false));
  }, [client, persistence]);

  useEffect(() => {
    if (restoring) return;
    const stops = [
      persistQueryClientSubscribe({
        queryClient: client, persister: persistence.cache.persister,
        buster: persistence.cache.buster, dehydrateOptions: persistence.cache.dehydrateOptions,
      }),
      persistQueryClientSubscribe({
        queryClient: client, persister: persistence.queue.persister,
        buster: persistence.queue.buster, dehydrateOptions: persistence.queue.dehydrateOptions,
      }),
      onlineManager.subscribe((online) => {
        if (online) resumeQueue(client);
      }),
      focusManager.subscribe((focused) => {
        if (focused) resumeQueue(client);
      }),
      // A new session (login after the token expired) is a reason to send what was waiting for it.
      session.subscribe(() => {
        if (session.get()) resumeQueue(client);
      }),
    ];
    resumeQueue(client); // what was restored from disk
    return () => {
      for (const stop of stops) stop();
    };
  }, [restoring, client, persistence]);

  return (
    <QueryClientProvider client={client}>
      <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>
    </QueryClientProvider>
  );
}
