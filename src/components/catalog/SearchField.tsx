import { useEffect, useRef, useState } from "react";
import { MAX_QUERY } from "../../lib/search-params";
import { Icon } from "../Icon";

export const SEARCH_DEBOUNCE_MS = 300;

interface Props {
  value: string;
  label: string;
  onCommit: (value: string) => void;
}

/**
 * Local text state, committed to the URL 300 ms after the last keystroke. The query key changes only on
 * commit, so only the last query reaches the network; TanStack Query aborts the previous in-flight one.
 */
export function SearchField({ value, label, onCommit }: Props) {
  const [text, setText] = useState(value);
  const committed = useRef(value);

  // The URL changed from outside (Back, a shared link, a suggestion): follow it.
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed === committed.current) return;
    const timer = setTimeout(() => {
      committed.current = trimmed;
      onCommit(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, onCommit]);

  return (
    <form
      className="find"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = text.trim();
        if (trimmed !== committed.current) {
          committed.current = trimmed;
          onCommit(trimmed);
        }
        (e.currentTarget.elements.namedItem("q") as HTMLInputElement | null)?.blur();
      }}
    >
      <Icon name="search" />
      <label className="vh" htmlFor="q">{label}</label>
      <input
        id="q"
        type="search"
        maxLength={MAX_QUERY}
        name="q"
        value={text}
        placeholder="Escríbelo como te salga…"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        onChange={(e) => setText(e.target.value)}
      />
    </form>
  );
}
