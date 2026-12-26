import { Link } from "react-router";
import { install, isAndroid, useInstall } from "../lib/install";
import { isStandalone } from "../lib/standalone";

/** The way in from other screens: on Android it installs right there; elsewhere it opens the tutorial. */
export function InstallEntry({ className }: { className: string }) {
  const state = useInstall();
  if (isStandalone() || state === "installed" || state === "installing") return null;
  if (isAndroid() && state === "ready") {
    return <button type="button" className={className} onClick={() => void install()}>Instalar 2V</button>;
  }
  return <Link className={className} to="/instalar">Instala la app</Link>;
}
