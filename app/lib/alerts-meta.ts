/**
 * Metadados do modulo Alertas (novo, reformulacao v2): saude dos fluxos de
 * automacao por cliente. Tabela ops_alerts e RPC ops_ingest_alert ja existem
 * no banco (owner-only por RLS; a RPC e SECURITY DEFINER e valida segredo
 * antes de inserir com source='webhook').
 */

export const ALERT_STATUSES = [
  { value: "aberto", label: "Aberto", dot: "bg-red-500" },
  { value: "resolvido", label: "Resolvido", dot: "bg-emerald-500" },
] as const;

export type AlertStatus = (typeof ALERT_STATUSES)[number]["value"];

export const ALERT_STATUS_VALUES = ALERT_STATUSES.map((s) => s.value) as [
  AlertStatus,
  ...AlertStatus[],
];

export function alertStatusLabel(status: string): string {
  return ALERT_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export const ALERT_SOURCES = [
  { value: "manual", label: "Manual" },
  { value: "webhook", label: "Automação" },
] as const;

export type AlertSource = (typeof ALERT_SOURCES)[number]["value"];

export function alertSourceLabel(source: string): string {
  return ALERT_SOURCES.find((s) => s.value === source)?.label ?? source;
}

export type Alert = {
  id: string;
  client_id: string | null;
  title: string;
  description: string | null;
  flow_name: string | null;
  status: AlertStatus;
  source: AlertSource;
  payload: Record<string, unknown> | null;
  created_by: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
};

export type ClientAlertCount = {
  clientId: string;
  clientName: string;
  clientSlug: string;
  open: number;
  resolved: number;
};
