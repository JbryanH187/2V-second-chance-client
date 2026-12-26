import { useOnline } from "../hooks/use-online";

export const OFFLINE_BANNER = "Sin conexión · Mostrando lo último que viste";

/** Reading offline works from the persisted cache; this tells the user why some things look old or are disabled. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <p className="offline-banner" role="status">
      {OFFLINE_BANNER}
    </p>
  );
}
