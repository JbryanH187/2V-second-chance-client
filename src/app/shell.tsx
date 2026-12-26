import { createContext, useContext, useEffect, useRef } from "react";

/** A screen with its own inner steps (selling) takes over the header's back button while it is mounted. */
interface Shell {
  setBack: (handler: (() => void) | null) => void;
  say: (text: string) => void;
}

export const ShellContext = createContext<Shell>({ setBack: () => undefined, say: () => undefined });

export function useShell(): Shell {
  return useContext(ShellContext);
}

/** While `handler` is non-null the back button calls it instead of going back in history. */
export function useBackHandler(handler: (() => void) | null): void {
  const { setBack } = useShell();
  const ref = useRef(handler);
  ref.current = handler;
  const active = handler !== null;
  useEffect(() => {
    if (!active) return;
    setBack(() => ref.current?.());
    return () => setBack(null);
  }, [active, setBack]);
}
