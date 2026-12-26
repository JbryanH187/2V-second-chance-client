import { useRegisterSW } from "virtual:pwa-register/react";

/**
 * "Hay una versión nueva · Actualizar". The service worker only takes over when the user says so (registerType
 * "prompt"), so an open form is never reloaded under their hands. The live region exists on every render so the
 * message is announced when it appears; it stays until the user acts.
 */
export function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // Look for a new version when the app is opened for a long time (installed PWAs are rarely reloaded).
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });

  return (
    <div className="toast-live" role="status">
      {needRefresh ? (
        <div className="toast">
          <p className="toast__text">Hay una versión nueva</p>
          <button type="button" onClick={() => void updateServiceWorker(true)}>
            Actualizar
          </button>
          <button type="button" onClick={() => setNeedRefresh(false)}>
            Más tarde
          </button>
        </div>
      ) : null}
    </div>
  );
}
