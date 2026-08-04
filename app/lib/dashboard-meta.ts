/**
 * Metadados e helpers do Dashboard: agrupamento de "minhas tarefas" por
 * vencimento e formatacao pt-BR das entradas do ops_activity_log.
 */

import { matchesDueFilter, type TaskPriority } from "@/lib/boards-meta";

export type DashboardTask = {
  id: string;
  title: string;
  board_id: string;
  board_name: string;
  due_date: string | null;
  priority: TaskPriority;
};

export type DashboardTaskGroups = {
  atrasadas: DashboardTask[];
  hoje: DashboardTask[];
  semana: DashboardTask[];
};

/** Agrupa as tarefas do usuario em atrasadas / vencem hoje / proximos 7 dias (grupos mutuamente exclusivos). */
export function groupDashboardTasks(tasks: DashboardTask[]): DashboardTaskGroups {
  const groups: DashboardTaskGroups = { atrasadas: [], hoje: [], semana: [] };
  for (const task of tasks) {
    if (matchesDueFilter(task.due_date, null, "atrasadas")) {
      groups.atrasadas.push(task);
    } else if (matchesDueFilter(task.due_date, null, "hoje")) {
      groups.hoje.push(task);
    } else if (matchesDueFilter(task.due_date, null, "semana")) {
      groups.semana.push(task);
    }
  }
  return groups;
}

export type ActivityLogRow = {
  id: string;
  entity_type: string;
  entity_id: string | null;
  actor_id: string | null;
  action: string;
  payload: Record<string, unknown> | null;
  at: string;
};

export type ActivityEntryView = ActivityLogRow & {
  actorName: string;
  verb: string;
  entityName: string | null;
};

/** Vocabulario pt-BR das combinacoes (entity_type, action) gravadas pelas Server Actions do sistema. */
const ACTIVITY_VERBS: Record<string, Record<string, string>> = {
  client: {
    created: "criou o cliente",
    updated: "atualizou o cliente",
    deactivated: "desativou o cliente",
    reactivated: "reativou o cliente",
  },
  client_financials: { updated: "atualizou o financeiro do cliente" },
  board: {
    created: "criou o board",
    archived: "arquivou o board",
    unarchived: "reabriu o board",
  },
  task: {
    created: "criou a tarefa",
    status_changed: "mudou o status da tarefa",
    completed: "concluiu a tarefa",
    deleted: "excluiu a tarefa",
  },
  portal_token: {
    created: "criou o link do portal",
    enabled: "ativou o portal",
    disabled: "desativou o portal",
    regenerated: "regenerou o link do portal",
  },
  credential: {
    created: "cadastrou a credencial",
    updated: "atualizou a credencial",
    updated_secret: "atualizou o segredo da credencial",
    deleted: "excluiu a credencial",
  },
  credential_grant: {
    granted: "liberou acesso a uma credencial",
    revoked: "revogou acesso a uma credencial",
  },
  profile: { updated: "atualizou um membro" },
  invite: { created: "convidou", deleted: "removeu o convite de" },
  alert: {
    created: "cadastrou um alerta",
    resolved: "resolveu um alerta",
    reopened: "reabriu um alerta",
  },
};

export function activityVerb(entityType: string, action: string): string {
  return ACTIVITY_VERBS[entityType]?.[action] ?? `${action} · ${entityType}`;
}

export function activityEntityLabel(entityType: string): string {
  const labels: Record<string, string> = {
    client: "cliente",
    client_financials: "financeiro",
    board: "board",
    task: "tarefa",
    portal_token: "portal",
    credential: "credencial",
    credential_grant: "acesso a credencial",
    profile: "membro",
    invite: "convite",
    alert: "alerta",
  };
  return labels[entityType] ?? entityType;
}
