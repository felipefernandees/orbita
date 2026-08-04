import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSessionProfile } from "@/lib/supabase/profile";
import {
  clientStatusLabel,
  type Attachment,
  type Checklist,
  type ChecklistItem,
  type Client,
  type ClientFinancials,
  type ContractFile,
} from "@/lib/clients-meta";
import { groupDashboardTasks, type DashboardTask } from "@/lib/dashboard-meta";
import { fetchTimeReport } from "@/lib/reports/time-report";
import { fetchChamadosTickets, fetchClientHours } from "@/lib/chamados-meta";
import { resolvePeriod } from "@/lib/time-meta";
import { formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClientFichaTabs } from "@/components/clients/client-ficha-tabs";
import { ClientDataForm } from "@/components/clients/client-data-form";
import { ClientActiveToggle } from "@/components/clients/client-active-toggle";
import { ClientFinancialsForm } from "@/components/clients/client-financials-form";
import { ClientFiles } from "@/components/clients/client-files";
import { ChecklistPanel } from "@/components/shared/checklist-panel";
import { ClientTasksSummary } from "@/components/boards/client-tasks-summary";
import { ClientOverviewTab } from "@/components/clients/client-overview-tab";
import { CofreView } from "@/components/cofre/cofre-view";
import type { Credential } from "@/lib/vault/vault-meta";
import { PortalTab } from "@/components/clients/portal-tab";
import type { PortalToken } from "@/lib/portal-meta";

export default async function ClientePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { supabase, user, profile } = await getSessionProfile();

  if (!user || !profile) {
    redirect("/login");
  }

  // Clientes e owner-only na reformulacao v2: nunca expor a ficha do cliente
  // (dados, financeiro, credenciais) pro collaborator, nem por URL direta.
  if (profile.role !== "owner") {
    redirect("/dashboard");
  }

  const isOwner = profile.role === "owner";

  const { data: client } = await supabase
    .from("ops_clients")
    .select("*")
    .eq("slug", slug)
    .maybeSingle<Client>();

  if (!client) {
    return (
      <div className="flex flex-col gap-4">
        <Link
          href="/clientes"
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para Clientes
        </Link>
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Cliente não encontrado</CardTitle>
            <CardDescription>
              Este cliente não existe ou você não tem acesso a ele.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  // Financeiro: buscado e renderizado SOMENTE para owner (checado no server).
  let financials: ClientFinancials | null = null;
  if (isOwner) {
    const { data } = await supabase
      .from("ops_client_financials")
      .select(
        "id, client_id, valor_contrato, recorrencia_mensal, notas, horas_contratadas_mes, custo_mensal"
      )
      .eq("client_id", client.id)
      .maybeSingle<ClientFinancials>();
    financials = data;
  }

  const [{ data: rawChecklists }, { data: rawItems }, { data: attachments }] =
    await Promise.all([
      supabase
        .from("ops_checklists")
        .select("id, client_id, name")
        .eq("client_id", client.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("ops_checklist_items")
        .select("id, checklist_id, name, done, parent_item_id, sort, visible_to_client, responsible")
        .order("sort", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("ops_attachments")
        .select("id, client_id, storage_path, filename, size, created_at, visible_to_client")
        .eq("client_id", client.id)
        .order("created_at", { ascending: false })
        .returns<Attachment[]>(),
    ]);

  const checklistIds = new Set((rawChecklists ?? []).map((c) => c.id));
  const itemsByChecklist = new Map<string, ChecklistItem[]>();
  for (const item of (rawItems ?? []) as ChecklistItem[]) {
    if (!checklistIds.has(item.checklist_id)) continue;
    const list = itemsByChecklist.get(item.checklist_id) ?? [];
    list.push(item);
    itemsByChecklist.set(item.checklist_id, list);
  }
  const checklists: Checklist[] = (rawChecklists ?? []).map((c) => ({
    id: c.id,
    client_id: c.client_id,
    name: c.name,
    items: itemsByChecklist.get(c.id) ?? [],
  }));

  // Credenciais do cliente (aba Credenciais): RLS filtra por owner/grant e a
  // coluna secret_ciphertext nunca vem (privilegio de coluna, ops_0011).
  const { data: credentials } = await supabase
    .from("ops_credentials")
    .select(
      "id, client_id, tool_name, label, username, notes, created_by, created_at, updated_at"
    )
    .eq("client_id", client.id)
    .order("tool_name", { ascending: true })
    .returns<Credential[]>();

  const { data: credProfiles } = await supabase
    .from("ops_profiles")
    .select("user_id, name, email, role")
    .order("name", { ascending: true });
  const profileNameById = new Map((credProfiles ?? []).map((p) => [p.user_id, p.name]));

  const grantsByCredential = new Map<string, string[]>();
  let portalGrantedCredentialIds = new Set<string>();
  if (isOwner && (credentials ?? []).length > 0) {
    const credentialIds = (credentials ?? []).map((c) => c.id);
    const [{ data: grants }, { data: portalGrants }] = await Promise.all([
      supabase
        .from("ops_credential_grants")
        .select("credential_id, user_id")
        .in("credential_id", credentialIds),
      supabase
        .from("ops_credential_portal_grants")
        .select("credential_id")
        .in("credential_id", credentialIds),
    ]);
    for (const g of grants ?? []) {
      const list = grantsByCredential.get(g.credential_id) ?? [];
      list.push(g.user_id);
      grantsByCredential.set(g.credential_id, list);
    }
    portalGrantedCredentialIds = new Set((portalGrants ?? []).map((g) => g.credential_id));
  }

  // Portal do cliente (aba Portal, Sprint 5): gestao owner-only.
  let portalToken: PortalToken | null = null;
  if (isOwner) {
    const { data } = await supabase
      .from("ops_portal_tokens")
      .select("id, client_id, token, enabled, created_at, last_seen_at")
      .eq("client_id", client.id)
      .maybeSingle<PortalToken>();
    portalToken = data;
  }

  // Contratos: bucket owner-only; a listagem so roda para owner.
  let contracts: ContractFile[] = [];
  if (isOwner) {
    const { data: objects } = await supabase.storage
      .from("ops-contracts")
      .list(client.id, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    contracts = (objects ?? [])
      .filter((o) => o.name)
      .map((o) => ({
        name: o.name.replace(/^[0-9a-f-]{36}-/, ""),
        path: `${client.id}/${o.name}`,
        size: (o.metadata?.size as number | undefined) ?? null,
        created_at: o.created_at ?? null,
      }));
  }

  // Visão geral (item 5, rodada 9): tela inicial do cliente com dados de
  // verdade, mesma densidade do dashboard geral porém escopados a ESTE
  // cliente. Board do cliente primeiro, porque tarefas e timer dependem dele.
  const { data: clientBoard } = await supabase
    .from("ops_boards")
    .select("id")
    .eq("client_id", client.id)
    .eq("type", "cliente")
    .maybeSingle();

  let overviewTaskGroups = groupDashboardTasks([]);
  let overviewRunningTimer: {
    taskId: string;
    boardId: string;
    taskTitle: string;
    startedAt: string;
  } | null = null;
  let overviewOpenTicketsCount = 0;

  if (clientBoard) {
    const { data: openTasksRaw } = await supabase
      .from("ops_tasks")
      .select("id, title, board_id, due_date, priority")
      .eq("board_id", clientBoard.id)
      .is("closed_at", null)
      .not("due_date", "is", null)
      .order("due_date", { ascending: true });

    const overviewTasks: DashboardTask[] = (openTasksRaw ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      board_id: t.board_id,
      board_name: client.name,
      due_date: t.due_date,
      priority: t.priority,
    }));
    overviewTaskGroups = groupDashboardTasks(overviewTasks);

    // Timer rodando de quem está olhando, só se for numa tarefa DESTE board -
    // senão o cartão fica sempre vazio no cliente errado.
    const { data: runningEntry } = await supabase
      .from("ops_time_entries")
      .select("id, started_at, task_id")
      .eq("user_id", user.id)
      .is("ended_at", null)
      .maybeSingle();

    if (runningEntry?.task_id) {
      const { data: runningTask } = await supabase
        .from("ops_tasks")
        .select("title, board_id")
        .eq("id", runningEntry.task_id)
        .eq("board_id", clientBoard.id)
        .maybeSingle();
      if (runningTask) {
        overviewRunningTimer = {
          taskId: runningEntry.task_id as string,
          boardId: runningTask.board_id,
          taskTitle: runningTask.title,
          startedAt: runningEntry.started_at as string,
        };
      }
    }
  }

  const chamados = await fetchChamadosTickets(supabase, { clientId: client.id });
  overviewOpenTicketsCount = chamados.filter(
    (t) => t.status !== "resolvido" && t.status !== "cancelado"
  ).length;

  const monthRange = resolvePeriod("este_mes");
  const { rows: monthRows } = await fetchTimeReport(
    supabase,
    {
      period: "custom",
      from: monthRange.start,
      to: monthRange.end,
      person: "todos",
      billable: "todos",
      clientId: client.id,
    },
    { userId: user.id, isOwner }
  );
  const overviewMonthHoursMs = monthRows.reduce(
    (sum, r) => sum + (r.entry.duration_ms ?? 0),
    0
  );
  const overviewMonthRangeLabel = `${formatDate(monthRange.start)} – ${formatDate(monthRange.end)}`;

  // Saldo de horas vem da MESMA função que a tela de chamados e o portal usam
  // (ops_client_hours_summary). A soma acima continua existindo porque responde
  // outra pergunta: quanto de trabalho aconteceu no mês, inclusive chamado
  // interno, que é a base do timesheet. As duas convivem no cartão, com a
  // diferença explicada em vez de escondida.
  const { hours: clientHours } = await fetchClientHours(supabase, client.id);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Link
          href="/clientes"
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para Clientes
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold tracking-tight">{client.name}</h1>
          <Badge variant="outline">{clientStatusLabel(client.status)}</Badge>
          {isOwner ? (
            <ClientActiveToggle
              clientId={client.id}
              clientName={client.name}
              active={client.active}
            />
          ) : null}
        </div>
      </div>

      <ClientFichaTabs defaultValue="visao-geral">
        <TabsList className="w-fit max-w-full overflow-x-auto">
          <TabsTrigger value="visao-geral">Visão geral</TabsTrigger>
          <TabsTrigger value="dados">Dados</TabsTrigger>
          {isOwner ? (
            <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
          ) : null}
          <TabsTrigger value="entregas">Entregas</TabsTrigger>
          <TabsTrigger value="checklist">Checklist</TabsTrigger>
          <TabsTrigger value="arquivos">Arquivos</TabsTrigger>
          <TabsTrigger value="credenciais">Credenciais</TabsTrigger>
          {isOwner ? <TabsTrigger value="portal">Portal</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="visao-geral" className="pt-2">
          <ClientOverviewTab
            entregasSummary={<ClientTasksSummary clientId={client.id} />}
            taskGroups={overviewTaskGroups}
            runningTimer={overviewRunningTimer}
            monthHoursMs={overviewMonthHoursMs}
            monthRangeLabel={overviewMonthRangeLabel}
            openTicketsCount={overviewOpenTicketsCount}
            hours={clientHours}
            recorrenciaMensal={financials?.recorrencia_mensal ?? null}
            custoMensal={financials?.custo_mensal ?? null}
          />
        </TabsContent>

        <TabsContent value="dados" className="pt-2">
          <ClientDataForm client={client} canEdit={isOwner} />
        </TabsContent>

        {isOwner && financials ? (
          <TabsContent value="financeiro" className="pt-2">
            <ClientFinancialsForm
              clientId={client.id}
              slug={client.slug}
              financials={financials}
            />
          </TabsContent>
        ) : null}

        {/* "Entregas": ex-aba "Tarefas" (board de tarefas do cliente), renomeada na reformulacao v2. */}
        <TabsContent value="entregas" className="pt-2">
          <ClientTasksSummary clientId={client.id} />
        </TabsContent>

        {/* "Checklist": ex-aba "Entregas" (itens de implantacao, visiveis no Portal). Renomeada para nao colidir com a nova "Entregas". */}
        <TabsContent value="checklist" className="pt-2">
          <ChecklistPanel
            clientId={client.id}
            slug={client.slug}
            checklists={checklists}
            newChecklistPlaceholder="Nome da nova checklist (ex.: Implantação do CRM)"
          />
        </TabsContent>

        <TabsContent value="arquivos" className="pt-2">
          <ClientFiles
            clientId={client.id}
            slug={client.slug}
            attachments={attachments ?? []}
            contracts={contracts}
            isOwner={isOwner}
          />
        </TabsContent>

        <TabsContent value="credenciais" className="pt-2">
          <CofreView
            credentials={credentials ?? []}
            clients={[{ id: client.id, name: client.name, slug: client.slug }]}
            profiles={credProfiles ?? []}
            grantsByCredential={grantsByCredential}
            portalGrantedCredentialIds={portalGrantedCredentialIds}
            profileNameById={profileNameById}
            isOwner={isOwner}
            fixedClientId={client.id}
          />
        </TabsContent>
        {isOwner ? (
          <TabsContent value="portal" className="pt-2">
            <PortalTab clientId={client.id} slug={client.slug} portalToken={portalToken} />
          </TabsContent>
        ) : null}
      </ClientFichaTabs>
    </div>
  );
}
