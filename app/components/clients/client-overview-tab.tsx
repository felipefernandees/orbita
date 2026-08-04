"use client";

import type { ReactNode } from "react";
import { MyTasksCard, RunningTimerCard, MyHoursCard } from "@/components/dashboard/dashboard-view";
import { useGoToTab } from "@/components/clients/client-ficha-tabs";
import { formatHoursMinutes } from "@/lib/time-meta";
import { formatBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ClientHours } from "@/lib/contracted-hours";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardTaskGroups } from "@/lib/dashboard-meta";

function OpenTicketsCard({ count }: { count: number }) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Chamados abertos</CardTitle>
      </CardHeader>
      <CardContent>
        <span className="text-2xl font-semibold tabular-nums">{count}</span>
      </CardContent>
    </Card>
  );
}

/** Link que pula direto pra aba Financeiro (a instrução sem o link era um beco sem saída). */
function GoToFinanceiroLink({ children }: { children: React.ReactNode }) {
  const goToTab = useGoToTab();
  return (
    <button
      type="button"
      onClick={() => goToTab("financeiro")}
      className="text-left text-sm text-brand underline underline-offset-2 hover:text-brand/80"
    >
      {children}
    </button>
  );
}

/**
 * Saldo de horas do cliente (item 6, rodada 9; unificado em 2026-08-03).
 *
 * Lê a MESMA fonte que a tela de chamados e o portal do cliente
 * (ops_client_hours_summary, via deriveClientHours). Antes disto esta ficha
 * tinha a própria cópia da conta e só conhecia a mensal, então mostrava um
 * número diferente das outras duas telas e ignorava as horas extras. Número
 * de hora diferente em duas telas destrói a confiança em todos os números,
 * não só naquele.
 *
 * Mostra sempre o que SOBRA, não só o que foi gasto: com 1h contratada e
 * 20min apontados, o que interessa é "restam 40min".
 *
 * `workedMs` é OUTRA pergunta: quanto de trabalho aconteceu para este cliente
 * no mês, inclusive chamado interno. Serve pro timesheet e pro pagamento, e
 * por isso não é igual ao consumo do pacote. Quando os dois divergem, a tela
 * diz de onde vem a diferença em vez de deixar você conferindo na mão.
 */
function ContractedHoursCard({
  hours,
  workedMs,
}: {
  hours: ClientHours;
  workedMs: number;
}) {
  const naoContaNoPacoteMs = Math.max(0, workedMs - hours.consumedMs);

  if (hours.empty) {
    return (
      <Card>
        <CardHeader className="border-b">
          <CardTitle variant="eyebrow">Horas do cliente</CardTitle>
        </CardHeader>
        <CardContent>
          <GoToFinanceiroLink>
            Sem pacote mensal. Defina em Financeiro, ou lance horas extras pela aba
            de Chamados.
          </GoToFinanceiroLink>
        </CardContent>
      </Card>
    );
  }

  const contractedMs = (hours.contractedHours ?? 0) * 3_600_000;
  const percent =
    contractedMs > 0 ? Math.min(100, Math.round((hours.consumedMs / contractedMs) * 100)) : 100;

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Horas do cliente</CardTitle>
        <CardDescription>
          {hours.contractedHours !== null
            ? `${formatHoursMinutes(hours.consumedMs)} de ${hours.contractedHours}h contratadas este mês`
            : `${formatHoursMinutes(hours.consumedMs)} usados este mês, sem pacote mensal`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {hours.contractedHours !== null ? (
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full",
                hours.overLimit ? "bg-red-500" : "bg-brand"
              )}
              style={{ width: `${percent}%` }}
            />
          </div>
        ) : null}

        {hours.overMonthlyMs > 0 ? (
          hours.extraBalanceMs > 0 ? (
            <p className="text-xs font-medium text-brand">
              Passou {formatHoursMinutes(hours.overMonthlyMs)} do pacote do mês,
              saindo das horas extras.
            </p>
          ) : (
            <p className="text-xs font-medium text-red-500">
              Passou {formatHoursMinutes(hours.overMonthlyMs)} do contratado,
              trabalhando de graça a partir daqui.
            </p>
          )
        ) : hours.contractedHours !== null ? (
          <p className="text-xs font-medium text-brand">
            Restam {formatHoursMinutes(hours.monthlyRemainingMs)} este mês.
          </p>
        ) : null}

        {hours.extraCreditedMs > 0 ? (
          <p className="text-xs text-muted-foreground">
            Horas extras disponíveis:{" "}
            <span className="font-medium text-foreground tabular-nums">
              {formatHoursMinutes(hours.extraBalanceMs)}
            </span>
            . Não expiram no fim do mês.
          </p>
        ) : null}

        {/* Desde a ops_0025 o chamado interno DESCONTA como qualquer outro,
            então esta linha só aparece quando alguém marcou um chamado como
            cortesia. Continua condicional: se não houver cortesia, some
            sozinha e a ficha não fala de algo que não existe. */}
        {naoContaNoPacoteMs > 0 ? (
          <p className="text-xs text-muted-foreground">
            Outras {formatHoursMinutes(naoContaNoPacoteMs)} foram trabalhadas em
            chamados marcados como cortesia e não descontam do pacote.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Resultado do mês (item 6): recorrência mensal - custo mensal, os dois cadastrados em Financeiro. */
function MonthResultCard({
  recorrenciaMensal,
  custoMensal,
}: {
  recorrenciaMensal: number | null;
  custoMensal: number | null;
}) {
  if (recorrenciaMensal === null || custoMensal === null) {
    return (
      <Card>
        <CardHeader className="border-b">
          <CardTitle variant="eyebrow">Resultado do mês</CardTitle>
        </CardHeader>
        <CardContent>
          <GoToFinanceiroLink>
            Cadastre recorrência mensal e custo mensal em Financeiro para calcular.
          </GoToFinanceiroLink>
        </CardContent>
      </Card>
    );
  }

  const resultado = recorrenciaMensal - custoMensal;
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle variant="eyebrow">Resultado do mês</CardTitle>
        <CardDescription>
          {formatBRL(recorrenciaMensal)} recorrência menos {formatBRL(custoMensal)} custo
        </CardDescription>
      </CardHeader>
      <CardContent>
        <span
          className={cn(
            "text-2xl font-semibold tabular-nums",
            resultado < 0 ? "text-red-500" : "text-brand"
          )}
        >
          {formatBRL(resultado)}
        </span>
      </CardContent>
    </Card>
  );
}

/**
 * "Tela inicial" do cliente (item 5, rodada 9): mesma densidade do dashboard
 * geral, mas com os números DESTE cliente. Reusa os cartões do dashboard
 * geral (MyTasksCard, RunningTimerCard, MyHoursCard, ClientTasksSummary) só
 * trocando título/dado - nenhum cartão novo pros que já existem. Chamados
 * abertos, horas contratadas e resultado do mês (item 6) não têm
 * equivalente na visão geral, únicos cartões novos de verdade.
 */
export function ClientOverviewTab({
  entregasSummary,
  taskGroups,
  runningTimer,
  monthHoursMs,
  monthRangeLabel,
  openTicketsCount,
  hours,
  recorrenciaMensal,
  custoMensal,
}: {
  /** `<ClientTasksSummary />` já renderizado pelo Server Component pai - é
   * async e busca dado com cookies, não pode ser importado direto aqui
   * dentro (isto virou Client Component pra ter useGoToTab). */
  entregasSummary: ReactNode;
  taskGroups: DashboardTaskGroups;
  runningTimer: { taskId: string; boardId: string; taskTitle: string; startedAt: string } | null;
  monthHoursMs: number;
  monthRangeLabel: string;
  openTicketsCount: number;
  hours: ClientHours;
  recorrenciaMensal: number | null;
  custoMensal: number | null;
}) {
  const totalTasks =
    taskGroups.atrasadas.length + taskGroups.hoje.length + taskGroups.semana.length;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 lg:grid-cols-3">
        <MyTasksCard
          taskGroups={taskGroups}
          title="Tarefas do cliente"
          description={
            totalTasks === 0
              ? "Nenhuma tarefa com prazo neste board."
              : "Tarefas com prazo neste board, por urgência."
          }
        />
        <div className="flex flex-col gap-3">
          <RunningTimerCard runningTimer={runningTimer} />
          <MyHoursCard ms={monthHoursMs} rangeLabel={monthRangeLabel} title="Horas no mês" />
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <OpenTicketsCard count={openTicketsCount} />
        <div className="lg:col-span-2">{entregasSummary}</div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <ContractedHoursCard hours={hours} workedMs={monthHoursMs} />
        <MonthResultCard recorrenciaMensal={recorrenciaMensal} custoMensal={custoMensal} />
      </div>
    </div>
  );
}
