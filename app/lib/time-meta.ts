/**
 * Metadados compartilhados do modulo Horas: tipo de time entry, presets de
 * periodo do relatorio e helpers de calculo (duracao, valor a pagar).
 * Fuso horario fixo America/Sao_Paulo (sem DST desde 2019): todo calculo de
 * "dia"/"semana" usa esse fuso explicitamente, independente de onde o
 * processo Node roda (Vercel roda em UTC).
 */

export const BR_TZ = "America/Sao_Paulo";
export const BR_OFFSET = "-03:00";

export type TimeEntry = {
  id: string;
  task_id: string | null;
  ticket_id: string | null;
  user_id: string;
  description: string | null;
  started_at: string;
  ended_at: string | null;
  duration_ms: number | null;
  billable: boolean;
  created_at: string;
};

export type TimeEntryWithTask = TimeEntry & {
  task_title: string | null;
  board_id: string | null;
  board_name: string | null;
  client_name: string | null;
};

/** Chave "YYYY-MM-DD" do dia em America/Sao_Paulo para um timestamp ISO. */
export function brDateKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BR_TZ }).format(new Date(iso));
}

/** Horario "HH:mm" em America/Sao_Paulo para um timestamp ISO. */
export function brTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: BR_TZ,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Constroi um timestamp ISO a partir de data+hora informadas pelo usuario, no fuso BR. */
export function buildBrTimestamp(date: string, time: string): string {
  return new Date(`${date}T${time}:00${BR_OFFSET}`).toISOString();
}

/** Ancora ao meio-dia BR: usado quando so a duracao foi informada (sem horario). */
export function buildBrNoonTimestamp(date: string): string {
  return new Date(`${date}T12:00:00${BR_OFFSET}`).toISOString();
}

export function computeDurationMs(startedAtIso: string, endedAtIso: string): number {
  return new Date(endedAtIso).getTime() - new Date(startedAtIso).getTime();
}

/** "26h30" a partir de uma duracao em ms (arredonda para o minuto). */
export function formatHoursMinutes(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "0h00";
  const totalMinutes = Math.round(ms / 60000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h${String(m).padStart(2, "0")}`;
}

/** Horas decimais (base minuto) usadas no calculo de pagamento. */
export function msToDecimalHours(ms: number | null | undefined): number {
  if (!ms || ms <= 0) return 0;
  const totalMinutes = Math.round(ms / 60000);
  return totalMinutes / 60;
}

export function formatDecimalHours(hours: number): string {
  return hours.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------------------------------------------------------------------------
// Presets de periodo do relatorio
// ---------------------------------------------------------------------------

export const PERIOD_PRESETS = [
  { value: "esta_semana", label: "Esta semana" },
  { value: "semana_passada", label: "Semana passada" },
  { value: "esta_quinzena", label: "Esta quinzena" },
  { value: "quinzena_passada", label: "Quinzena passada" },
  { value: "este_mes", label: "Este mês" },
  { value: "mes_passado", label: "Mês passado" },
  { value: "custom", label: "Período customizado" },
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]["value"];

function brNow(): Date {
  return new Date();
}

function brParts(d: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: BR_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = fmt.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: get("weekday"),
  };
}

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

/** Data "YYYY-MM-DD" (dia civil BR) somada de N dias, sem depender do fuso do processo. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  // Meio-dia UTC evita qualquer problema de borda de fuso na soma de dias.
  const base = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  base.setUTCDate(base.getUTCDate() + days);
  return `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, "0")}-${String(base.getUTCDate()).padStart(2, "0")}`;
}

/** Segunda-feira (dateKey) da semana BR que contem `d`. */
function mondayOf(d: Date): string {
  const { year, month, day, weekday } = brParts(d);
  const todayKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const offset = WEEKDAY_INDEX[weekday] ?? 0;
  return addDaysToDateKey(todayKey, -offset);
}

export type DateRange = { start: string; end: string }; // dateKeys "YYYY-MM-DD", inclusive

/** Range da semana (seg-dom) que contem `baseDateKey` (ou hoje). */
export function weekRange(baseDateKey?: string): DateRange {
  const base = baseDateKey ? new Date(`${baseDateKey}T12:00:00${BR_OFFSET}`) : brNow();
  const monday = mondayOf(base);
  return { start: monday, end: addDaysToDateKey(monday, 6) };
}

export function shiftWeek(baseDateKey: string, weeks: number): string {
  return addDaysToDateKey(baseDateKey, weeks * 7);
}

export function todayKey(): string {
  const { year, month, day } = brParts(brNow());
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function monthRange(year: number, month: number): DateRange {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

/** Resolve um preset (ou custom) para um DateRange de dateKeys BR. */
export function resolvePeriod(
  preset: PeriodPreset,
  custom?: { from?: string; to?: string }
): DateRange {
  const { year, month, day } = brParts(brNow());

  if (preset === "custom") {
    const from = custom?.from ?? todayKey();
    const to = custom?.to ?? todayKey();
    return from <= to ? { start: from, end: to } : { start: to, end: from };
  }

  if (preset === "esta_semana") return weekRange();
  if (preset === "semana_passada") {
    const thisWeek = weekRange();
    return { start: shiftWeek(thisWeek.start, -1), end: shiftWeek(thisWeek.end, -1) };
  }

  if (preset === "esta_quinzena") {
    const mm = String(month).padStart(2, "0");
    if (day <= 15) return { start: `${year}-${mm}-01`, end: `${year}-${mm}-15` };
    return { start: `${year}-${mm}-16`, end: monthRange(year, month).end };
  }
  if (preset === "quinzena_passada") {
    if (day <= 15) {
      // quinzena passada = segunda metade do mes anterior
      const prevMonth = month === 1 ? 12 : month - 1;
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonthRange = monthRange(prevYear, prevMonth);
      return { start: `${prevYear}-${String(prevMonth).padStart(2, "0")}-16`, end: prevMonthRange.end };
    }
    return { start: `${year}-${String(month).padStart(2, "0")}-01`, end: `${year}-${String(month).padStart(2, "0")}-15` };
  }

  if (preset === "este_mes") return monthRange(year, month);
  if (preset === "mes_passado") {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    return monthRange(prevYear, prevMonth);
  }

  return weekRange();
}

/** Converte um DateRange (dateKeys) em bounds ISO (inicio 00:00 BR, fim 23:59:59.999 BR) para filtrar started_at. */
export function rangeToIsoBounds(range: DateRange): { gte: string; lt: string } {
  const gte = new Date(`${range.start}T00:00:00${BR_OFFSET}`).toISOString();
  const lt = new Date(`${addDaysToDateKey(range.end, 1)}T00:00:00${BR_OFFSET}`).toISOString();
  return { gte, lt };
}

function daysBetween(startKey: string, endKey: string): number {
  const [sy, sm, sd] = startKey.split("-").map(Number);
  const [ey, em, ed] = endKey.split("-").map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.round((end - start) / 86400000);
}

/** Desloca um range inteiro para tras/frente pela sua propria duracao (navegacao anterior/proxima, generica pra qualquer preset). */
export function shiftRange(range: DateRange, direction: 1 | -1): DateRange {
  const spanDays = daysBetween(range.start, range.end) + 1;
  return {
    start: addDaysToDateKey(range.start, direction * spanDays),
    end: addDaysToDateKey(range.end, direction * spanDays),
  };
}

/** Lista de dateKeys entre start e end, inclusive (usado para montar 1 card por dia no periodo). */
export function enumerateDays(range: DateRange): string[] {
  const count = daysBetween(range.start, range.end) + 1;
  const days: string[] = [];
  for (let i = 0; i < count; i++) days.push(addDaysToDateKey(range.start, i));
  return days;
}

/** Nome do dia da semana por extenso (BR), com inicial maiuscula, a partir de um dateKey. */
export function weekdayLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00${BR_OFFSET}`);
  const label = new Intl.DateTimeFormat("pt-BR", { timeZone: BR_TZ, weekday: "long" }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Abreviacao do dia da semana (BR), ex. "Seg", "Ter": usado no cabecalho da grade do timesheet. */
export function weekdayShortLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00${BR_OFFSET}`);
  const label = new Intl.DateTimeFormat("pt-BR", { timeZone: BR_TZ, weekday: "short" })
    .format(date)
    .replace(".", "");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** true se o dateKey corresponde ao dia de hoje em America/Sao_Paulo. */
export function isTodayKey(dateKey: string): boolean {
  return dateKey === todayKey();
}

export const BILLABLE_FILTERS = [
  { value: "todos", label: "Billable e não billable" },
  { value: "billable", label: "Só billable" },
  { value: "nao_billable", label: "Só não billable" },
] as const;

export type BillableFilter = (typeof BILLABLE_FILTERS)[number]["value"];
