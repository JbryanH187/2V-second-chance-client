import { useQuery } from "@tanstack/react-query";
import { conversationsQuery } from "../api/queries";
import { useUser } from "../auth/session";
import { useOnline } from "./use-online";
import { useVisible } from "./use-visible";

/** The list of conversations, refreshed every 15 s while the tab is visible and online (unread counts). */
export function useConversations() {
  const user = useUser();
  const online = useOnline();
  const visible = useVisible();
  return useQuery({
    ...conversationsQuery(user?.id ?? ""),
    enabled: !!user,
    refetchInterval: visible && online ? 15_000 : false,
  });
}
