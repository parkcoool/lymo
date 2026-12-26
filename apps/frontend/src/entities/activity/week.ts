// Statistics are local, opt-in and deliberately have no free-form fields.
const totals = {
  visits: 0, searches: 0, matches: 0, misses: 0, outages: 0, connections: 0,
  identified: 0, unknown: 0, lookupErrors: 0, opens: 0, reads: 0, finished: 0,
  early: 0, likes: 0, lines: 0, words: 0, examples: 0,
  preparations: 0, loadingMs: 0, generation: 0, generatedMs: 0,
};
export type Counts = typeof totals;
export type Day = Counts & { day: number };
export type Week = { enabled: boolean; days: Day[] };
export type Action = "visit" | "matched" | "empty" | "outage" | "connect" |
  "identified" | "unknown" | "lookupError" | "open" | "finished" | "early" | "like" | "line" | "word" | "example";
export type Activity = Action | { type: "ready"; ms: number; generating: boolean };
const keys = Object.keys(totals) as (keyof Counts)[];

export function calendarDay(now = new Date()) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000;
}

export function restoreWeek(raw: string | null, today: number): Week {
  const empty = { enabled: false, days: [] };
  if (!raw) return empty;
  const parsed = JSON.parse(raw);
  if (!parsed || parsed.enabled !== true || !Array.isArray(parsed.days)) return empty;
  const days: Day[] = [];
  for (const item of parsed.days) {
    if (!Number.isInteger(item?.day) || item.day > today || item.day <= today - 7 ||
      days.some(d => d.day === item.day)) continue;
    const day = { day: item.day, ...totals };
    for (const key of keys) {
      if (Number.isSafeInteger(item[key]) && item[key] >= 0 && item[key] <= 1e12) day[key] = item[key];
    }
    days.push(day);
  }
  return { enabled: true, days };
}

export function record(week: Week, event: Activity, today: number): Week {
  if (!week.enabled) return week;
  const day: Day = { ...totals, ...week.days.find(d => d.day === today), day: today };
  switch (event) {
    case "visit": day.visits++; break;
    case "connect": day.connections++; break;
    case "matched": day.searches++; day.matches++; break;
    case "empty": day.searches++; day.misses++; break;
    case "outage": day.searches++; day.outages++; break;
    case "identified": day.identified++; break;
    case "unknown": day.unknown++; break;
    case "lookupError": day.lookupErrors++; break;
    case "open": day.opens++; break;
    case "finished": day.finished++; break;
    case "early": day.early++; break;
    case "like": day.likes++; break;
    case "line": day.lines++; break;
    case "word": day.words++; break;
    case "example": day.examples++; break;
    default: {
      if (event.type !== "ready") return week;
      day.reads++;
      if (!Number.isFinite(event.ms) || event.ms < 0 || event.ms > 360_000) break;
      if (event.generating) {
        day.generation++;
        day.generatedMs += Math.round(event.ms);
      } else {
        day.preparations++;
        day.loadingMs += Math.round(event.ms);
      }
    }
  }
  return { enabled: true, days: [...week.days.filter(d => d.day > today - 7 && d.day < today), day] };
}

export function summarize(week: Week, today: number) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = today - 6 + i;
    return week.days.find(item => item.day === day) ?? { ...totals, day };
  });
  const sum = { ...totals };
  for (const day of days) for (const key of keys) sum[key] += day[key];
  return { days, sum, activeDays: days.filter(d => d.visits > 0 || d.opens > 0 || d.reads > 0 || d.examples > 0).length };
}
