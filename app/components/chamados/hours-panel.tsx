"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { formatHoursMinutes } from "@/lib/time-meta";
import { formatDateTime } from "@/lib/format";
import type { ClientHours } from "@/lib/contracted-hours";
import type { HourCredit } from "@/lib/actions/hour-credits";
import {
  creditarHorasAction,
  removerCreditoHorasAction,
} from "@/lib/actions/hour-credits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Horas do cliente no topo da tela de chamados: quanto tem, quanto sobrou e o
 * botão de lançar hora extra.
 *
 * Duas coisas diferentes convivem aqui e a tela precisa deixar isso claro:
 *   MENSAL contratada, que zera todo mês (vem do financeiro, é contrato).
 *   EXTRA avulsa, que não expira (lançada aqui mesmo, é venda ou cortesia).
 *
 * Sem nenhuma das duas cadastradas, o painel some inteiro: é o estado normal
 * da maioria dos clientes, não uma exceção que merece aviso na cara.
 */

function Bloco({
  rotulo,
  valor,
  destaque,
}: {
  rotulo: string;
  valor: string;
  destaque?: "brand" | "alerta";
}) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      <span
        className={cn(
          "text-lg font-semibold tabular-nums",
          destaque === "brand" && "text-brand",
          destaque === "alerta" && "text-red-500"
        )}
      >
        {valor}
      </span>
    </div>
  );
}

function DialogAdicionarHoras({
  clientId,
  clientSlug,
  clientName,
}: {
  clientId: string;
  clientSlug?: string;
  clientName?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [horas, setHoras] = useState("");
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();

  function salvar() {
    setErro(null);
    startTransition(async () => {
      const r = await creditarHorasAction({
        clientId,
        clientSlug,
        hours: Number(horas.replace(",", ".")),
        note: nota.trim() || undefined,
      });
      if (r.error) {
        setErro(r.error);
        return;
      }
      toast.success("Horas extras lançadas.");
      setAberto(false);
      setHoras("");
      setNota("");
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger
        render={
          <Button type="button" size="sm" variant="outline" aria-label="Lançar horas extras para este cliente">
            <Plus data-icon="inline-start" />
            Horas extras
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Lançar horas extras</DialogTitle>
          <DialogDescription>
            {clientName ? `${clientName}. ` : ""}
            Horas a mais, fora do pacote mensal. Elas não expiram no fim do mês e
            só começam a ser usadas depois que a mensal do mês acabar.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="horas-extras" className="text-sm font-medium">
              Quantas horas
            </label>
            <Input
              id="horas-extras"
              inputMode="decimal"
              placeholder="Ex.: 5 ou 2,5"
              value={horas}
              onChange={(e) => setHoras(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="nota-extras" className="text-sm font-medium">
              Observação
            </label>
            <Input
              id="nota-extras"
              placeholder="Ex.: pacote extra cobrado na NF de agosto"
              maxLength={500}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Daqui a três meses isto vai ser a única explicação do lançamento.
            </p>
          </div>
          {erro ? <p className="text-sm text-destructive">{erro}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAberto(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={salvando || !horas.trim()}>
            {salvando ? "Lançando..." : "Lançar horas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinhaCredito({ credito, clientSlug }: { credito: HourCredit; clientSlug?: string }) {
  const [removendo, startTransition] = useTransition();

  function remover() {
    startTransition(async () => {
      const r = await removerCreditoHorasAction({ creditId: credito.id, clientSlug });
      if (r.error) toast.error(r.error);
      else toast.success("Lançamento removido.");
    });
  }

  return (
    <li className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="flex min-w-0 flex-col">
        <span className="font-medium tabular-nums">+{credito.hours}h</span>
        <span className="truncate text-xs text-muted-foreground">
          {credito.note || "Sem observação"} · {formatDateTime(credito.createdAt)}
          {credito.createdByName ? ` · ${credito.createdByName}` : ""}
        </span>
      </span>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={`Remover lançamento de ${credito.hours} horas`}
        disabled={removendo}
        onClick={remover}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

export function HoursPanel({
  hours,
  credits,
  clientId,
  clientSlug,
  clientName,
  isOwner,
}: {
  hours: ClientHours;
  credits: HourCredit[];
  clientId: string;
  clientSlug?: string;
  clientName?: string;
  isOwner: boolean;
}) {
  const [historicoAberto, setHistoricoAberto] = useState(false);

  // Nada cadastrado e nada pra lançar: o painel só aparece pro owner, como
  // porta de entrada pra lançar a primeira hora extra.
  if (hours.empty && !isOwner) return null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {hours.contractedHours !== null ? (
          <>
            <Bloco rotulo="Contratadas por mês" valor={`${hours.contractedHours}h`} />
            <div className="hidden h-8 w-px bg-border sm:block" />
            <Bloco
              rotulo={hours.overMonthlyMs > 0 ? "Passou do pacote do mês" : "Restam este mês"}
              valor={
                hours.overMonthlyMs > 0
                  ? formatHoursMinutes(hours.overMonthlyMs)
                  : formatHoursMinutes(hours.monthlyRemainingMs)
              }
              destaque={hours.overLimit ? "alerta" : "brand"}
            />
          </>
        ) : (
          <Bloco rotulo="Contratadas por mês" valor="Sem pacote mensal" />
        )}

        {hours.extraCreditedMs > 0 ? (
          <>
            <div className="hidden h-8 w-px bg-border sm:block" />
            <Bloco
              rotulo="Extras disponíveis"
              valor={formatHoursMinutes(hours.extraBalanceMs)}
              destaque="brand"
            />
          </>
        ) : null}

        {isOwner ? (
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {credits.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={historicoAberto}
                aria-label={
                  historicoAberto
                    ? "Esconder lançamentos de horas extras"
                    : "Ver lançamentos de horas extras"
                }
                onClick={() => setHistoricoAberto((v) => !v)}
              >
                {historicoAberto ? "Esconder lançamentos" : `Lançamentos (${credits.length})`}
              </Button>
            ) : null}
            <DialogAdicionarHoras
              clientId={clientId}
              clientSlug={clientSlug}
              clientName={clientName}
            />
          </div>
        ) : null}
      </div>

      {/* A mensal zera todo mês e a extra não: dizer isso na tela evita a
          pergunta "por que sobrou 2h se o pacote é de 2h?". Sem pacote
          mensal cadastrado, a frase muda: falar de "mensal" num cliente que
          não tem mensal confunde em vez de explicar. */}
      {hours.extraCreditedMs > 0 ? (
        <p className="text-xs text-muted-foreground">
          {hours.contractedHours !== null
            ? "O pacote mensal zera no fim do mês. As horas extras não expiram e só começam a ser usadas depois que a mensal acaba."
            : "Este cliente não tem pacote mensal. As horas extras não expiram e são consumidas conforme o tempo for apontado."}
        </p>
      ) : null}

      {historicoAberto && credits.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border border-t border-border pt-1">
          {credits.map((c) => (
            <LinhaCredito key={c.id} credito={c} clientSlug={clientSlug} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
