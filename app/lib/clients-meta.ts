/**
 * Metadados compartilhados do modulo Clientes: statuses do pipeline,
 * statuses padrao de board e tipos usados em paginas e componentes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const CLIENT_STATUSES = [
  { value: "aguardando_assinatura", label: "Aguardando assinatura", dot: "bg-slate-400" },
  { value: "onboarding", label: "Onboarding", dot: "bg-sky-400" },
  { value: "aguardando_acessos", label: "Aguardando acessos", dot: "bg-amber-400" },
  { value: "desenvolvimento", label: "Desenvolvimento", dot: "bg-blue-500" },
  { value: "monitoramento", label: "Monitoramento", dot: "bg-violet-400" },
  { value: "aguardando_cliente", label: "Aguardando cliente", dot: "bg-orange-400" },
  { value: "recorrencia_mensal", label: "Recorrência mensal", dot: "bg-emerald-500" },
  { value: "finalizado", label: "Finalizado", dot: "bg-zinc-500" },
] as const;

export type ClientStatus = (typeof CLIENT_STATUSES)[number]["value"];

export const CLIENT_STATUS_VALUES = CLIENT_STATUSES.map((s) => s.value) as [
  ClientStatus,
  ...ClientStatus[],
];

export function clientStatusLabel(status: string): string {
  return CLIENT_STATUSES.find((s) => s.value === status)?.label ?? status;
}

/**
 * Resolve slug -> ClientLite pras rotas escopadas por cliente
 * (clientes/[slug]/entregas, /chamados, /horas, /cofre). A RLS de
 * ops_clients já restringe o que cada papel enxerga (owner tudo,
 * colaborador só quem é membro). Null aqui cobre tanto "não existe" quanto
 * "existe mas não é meu", sem distinguir os dois pro usuário.
 */
export async function getClientBySlug(
  supabase: SupabaseClient,
  slug: string
): Promise<ClientLite | null> {
  const { data } = await supabase
    .from("ops_clients")
    .select("id, name, slug, endereco")
    .eq("slug", slug)
    .maybeSingle<ClientLite>();
  return data ?? null;
}

/** Reexportado por compat: statuses padrao agora vivem em boards-meta.ts (dominio de board). */
export { DEFAULT_BOARD_STATUSES } from "./boards-meta";

/**
 * Versão enxuta de Client pro seletor de contexto na sidebar (nunca inclui
 * campo sensível): id, nome, slug pra montar a URL escopada, e endereço pra
 * segunda linha do seletor estilo GoHighLevel. Não existe coluna de cidade
 * separada no schema hoje, então a segunda linha usa o endereço como veio.
 */
export type ClientLite = {
  id: string;
  name: string;
  slug: string;
  endereco: string | null;
};

export type Client = {
  id: string;
  name: string;
  slug: string;
  status: ClientStatus;
  cnpj: string | null;
  cpf: string | null;
  email: string | null;
  whatsapp: string | null;
  endereco: string | null;
  socio_admin: string | null;
  produto: string | null;
  tempo_implementacao: string | null;
  start_date: string | null;
  created_at: string;
  updated_at: string;
  /** "Ainda aparece no meu dia a dia" - separado do `status` de pipeline. */
  active: boolean;
};

export type ClientFinancials = {
  id: string;
  client_id: string;
  valor_contrato: number | null;
  recorrencia_mensal: number | null;
  notas: string | null;
  /** Horas contratadas por mês e custo mensal (item 6, rodada 9): owner-only, nunca vai pro portal. */
  horas_contratadas_mes: number | null;
  custo_mensal: number | null;
};

export type ChecklistResponsible = "equipe" | "cliente";

export type ChecklistItem = {
  id: string;
  checklist_id: string;
  name: string;
  done: boolean;
  parent_item_id: string | null;
  sort: number;
  visible_to_client: boolean;
  responsible: ChecklistResponsible;
};

export type Checklist = {
  id: string;
  client_id: string | null;
  task_id?: string | null;
  name: string;
  items: ChecklistItem[];
};

export type Attachment = {
  id: string;
  client_id: string | null;
  task_id?: string | null;
  storage_path: string;
  filename: string;
  size: number | null;
  created_at: string;
  visible_to_client: boolean;
};

export type ContractFile = {
  name: string;
  path: string;
  size: number | null;
  created_at: string | null;
};
