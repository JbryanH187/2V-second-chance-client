/** Seconds left until an ISO instant (never negative). */
export function secondsUntil(iso: string | null | undefined, now: number): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - now) / 1000)) : 0;
}

/** "12:05" under an hour; "2 h 05 min" under a day; "3 d 4 h" beyond. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
}

/** The same time as the lists say it: "quedan 12 min". */
export function formatLeft(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  if (s < 3600) return `quedan ${Math.max(1, Math.ceil(s / 60))}\u00a0min`;
  if (s < 86400) return `quedan ${Math.ceil(s / 3600)}\u00a0h`;
  return `quedan ${Math.ceil(s / 86400)}\u00a0d`;
}

const clock = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const dayAndClock = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "hoy, 6:00 p.m.", "mañana, 12:00 p.m.", or the weekday and date for anything further. */
export function formatWhen(iso: string, now: number = Date.now()): string {
  const at = new Date(iso);
  const days = Math.round((startOfDay(at) - startOfDay(new Date(now))) / 86_400_000);
  if (days === 0) return `hoy, ${clock.format(at)}`;
  if (days === 1) return `mañana, ${clock.format(at)}`;
  return dayAndClock.format(at);
}

export const formatClockTime = (iso: string): string => clock.format(new Date(iso));

/** The three quick times of the proposal sheet, from `now`: only those still ahead and within the API's 7 days. */
export function quickTimes(now: Date): Array<{ label: string; at: Date }> {
  const at = (days: number, hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0, 0);
  const options = [
    { label: "Hoy, 6 de la tarde", at: at(0, 18) },
    { label: "Mañana, 12 del día", at: at(1, 12) },
    { label: "Mañana, 6 de la tarde", at: at(1, 18) },
  ];
  // The API wants a future time: leave a margin so "hoy, 6" is not offered at 5:59.
  return options.filter((o) => o.at.getTime() - now.getTime() > 30 * 60_000);
}

/** Value for <input type="datetime-local"> (local time, no seconds). */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
