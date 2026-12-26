// vite-plugin-pwa serves this virtual module at build time; tests get an inert one (no service worker in jsdom).
export function useRegisterSW() {
  const noop = () => {};
  return {
    needRefresh: [false, noop] as const,
    offlineReady: [false, noop] as const,
    updateServiceWorker: () => Promise.resolve(),
  };
}
