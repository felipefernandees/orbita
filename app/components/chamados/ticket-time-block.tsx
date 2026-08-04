"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Play, Square, Trash2 } from "lucide-react";
import {
  apagarTempoTicketAction,
  atualizarTempoTicketAction,
  startTicketTimerAction,
  stopTimerAction,
} from "@/lib/actions/time-entries";
import {
  alternarDescontoTicketAction,
  apontarTempoTicketAction,
} from "@/lib/actions/tickets";
import { formatHoursMinutes } from "@/lib/time-meta";
import { formatDateTime } from "@/lib/format";
import type { TicketInterno } from "@/components/chamados/chamados-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Tempo dentro do chamado: timer, lançamento manual e a lista de apontamentos
 * com editar e apagar. Antes disto, apontar hora aqui era só um campo de
 * minutos, e corrigir um erro exigia ir na tela de Horas.
 *
 * O timer NÃO é novo: chama startTicketTimerAction/stopTimerAction, que usam a
 * mesma ops_time_entries e a mesma regra de um timer por pessoa do timer de
 * tarefas. O relógio da tela é só enfeite; o que vale é o started_at gravado
 * no servidor, então fechar a aba não perde nem inventa tempo.
 */

/** A partir daqui o timer é suspeito de ter sido esquecido ligado. */
const LIMITE_SUSPEITO_MS = 8 * 60 * 60 * 1000;

function cronometro(inicioMs: number, agoraMs: number) {
  const total = Math.max(0, Math.floor((agoraMs - inicioMs) / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(total / 3600))}:${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
}

function TimerRodando({ ticket }: { ticket: TicketInterno }) {
  const timer = ticket.timerAtivo!;
  const inicioMs = new Date(timer.startedAt).getTime();
  const [agora, setAgora] = useState(() => Date.now());
  const [dialogAberto, setDialogAberto] = useState(false);
  const [minutos, setMinutos] = useState("");
  const [descricao, setDescricao] = useState("");
  const [parando, startTransition] = useTransition();

  useEffect(() => {
    const i = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const decorridoMs = agora - inicioMs;
  const suspeito = decorridoMs > LIMITE_SUSPEITO_MS;

  function abrirParada() {
    // Pré-preenche com o tempo corrido, arredondado pra minuto. Em timer
    // suspeito o campo já vem em foco pra ser corrigido antes de gravar.
    setMinutos(String(Math.max(1, Math.round(decorridoMs / 60000))));
    setDialogAberto(true);
  }

  function parar(usarCorrecao: boolean) {
    startTransition(async () => {
      const r = await stopTimerAction({
        description: descricao.trim() || undefined,
        durationMinutes: usarCorrecao ? Number(minutos) : undefined,
      });
      if (r.error) {
        toast.error(r.error);
        return;
      }
      toast.success("Tempo registrado.");
      setDialogAberto(false);
      setDescricao("");
    });
  }

  return (
    <>
      <div
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2",
          suspeito ? "border-amber-500/50 bg-amber-500/10" : "border-brand/30 bg-brand/10"
        )}
      >
        <span className="flex items-center gap-2">
          <span className="flex size-1.5 animate-pulse rounded-full bg-brand" aria-hidden="true" />
          <span className="font-mono text-sm tabular-nums">
            {cronometro(inicioMs, agora)}
          </span>
        </span>
        <span className="text-xs text-muted-foreground">
          desde {formatDateTime(timer.startedAt)}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label="Parar o timer deste chamado e registrar o tempo"
          onClick={abrirParada}
        >
          <Square data-icon="inline-start" className="fill-current" />
          Parar
        </Button>
        {suspeito ? (
          <p className="w-full text-xs text-amber-600 dark:text-amber-400">
            Este timer está rodando há mais de 8 horas. Confira o tempo antes de
            registrar: dá pra corrigir na hora de parar.
          </p>
        ) : null}
      </div>

      <Dialog open={dialogAberto} onOpenChange={setDialogAberto}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Parar timer</DialogTitle>
            <DialogDescription>
              O timer marcou {formatHoursMinutes(decorridoMs)}. Confira ou ajuste
              antes de registrar.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="minutos-parar" className="text-sm font-medium">
                Tempo em minutos
              </label>
              <Input
                id="minutos-parar"
                inputMode="numeric"
                value={minutos}
                onChange={(e) => setMinutos(e.target.value)}
                autoFocus={suspeito}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="descricao-parar" className="text-sm font-medium">
                O que foi feito
              </label>
              <Input
                id="descricao-parar"
                maxLength={500}
                placeholder="Opcional"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => parar(false)}
              disabled={parando}
              aria-label="Registrar exatamente o tempo que o timer marcou"
            >
              Usar o tempo do timer
            </Button>
            <Button
              onClick={() => parar(true)}
              disabled={parando || !minutos.trim()}
              aria-label="Registrar o tempo corrigido"
            >
              {parando ? "Registrando..." : "Registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function LinhaApontamento({
  apontamento,
  podeMexer,
}: {
  apontamento: TicketInterno["apontamentos"][number];
  podeMexer: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [minutos, setMinutos] = useState(String(Math.round(apontamento.durationMs / 60000)));
  const [descricao, setDescricao] = useState(apontamento.description ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();

  function salvar() {
    setErro(null);
    startTransition(async () => {
      const r = await atualizarTempoTicketAction({
        entryId: apontamento.id,
        minutos: Number(minutos),
        descricao: descricao.trim() || null,
      });
      if (r.error) {
        setErro(r.error);
        return;
      }
      toast.success("Apontamento atualizado.");
      setEditando(false);
    });
  }

  function apagar() {
    startTransition(async () => {
      const r = await apagarTempoTicketAction({ entryId: apontamento.id });
      if (r.error) toast.error(r.error);
      else toast.success("Apontamento apagado. O saldo do cliente já voltou.");
    });
  }

  return (
    <li className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
      <span className="font-medium tabular-nums">
        {formatHoursMinutes(apontamento.durationMs)}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {apontamento.userName} · {formatDateTime(apontamento.startedAt)}
        {apontamento.description ? ` · ${apontamento.description}` : ""}
      </span>

      {podeMexer ? (
        <span className="flex items-center gap-1">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Editar apontamento de ${formatHoursMinutes(apontamento.durationMs)}`}
            onClick={() => setEditando(true)}
          >
            <Pencil />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Apagar apontamento de ${formatHoursMinutes(apontamento.durationMs)}`}
            disabled={salvando}
            onClick={apagar}
          >
            <Trash2 />
          </Button>
        </span>
      ) : null}

      <Dialog open={editando} onOpenChange={setEditando}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Editar apontamento</DialogTitle>
            <DialogDescription>
              Isto muda a hora que o cliente vê e o saldo do mês. O dia do
              lançamento continua o mesmo.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`min-${apontamento.id}`} className="text-sm font-medium">
                Tempo em minutos
              </label>
              <Input
                id={`min-${apontamento.id}`}
                inputMode="numeric"
                value={minutos}
                onChange={(e) => setMinutos(e.target.value)}
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`desc-${apontamento.id}`} className="text-sm font-medium">
                O que foi feito
              </label>
              <Input
                id={`desc-${apontamento.id}`}
                maxLength={500}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>
            {erro ? <p className="text-sm text-destructive">{erro}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando || !minutos.trim()}>
              {salvando ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

/**
 * Cortesia: este chamado desconta ou não do pacote do cliente.
 *
 * O padrão é descontar (ops_0025). Este controle existe pra
 * a exceção, que quase sempre é decidida DEPOIS: ele resolve, vê que demorou
 * mais do que devia e decide não tirar do pacote daquele cliente.
 */
function ControleDesconto({ ticket }: { ticket: TicketInterno }) {
  const [pendente, startTransition] = useTransition();

  function alternar() {
    startTransition(async () => {
      const r = await alternarDescontoTicketAction({
        ticketId: ticket.id,
        desconta: !ticket.descontaDoPacote,
      });
      if (r.error) toast.error(r.error);
      else toast.success(r.success ?? "Pronto.");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={cn(
          "text-xs",
          ticket.descontaDoPacote ? "text-muted-foreground" : "text-brand font-medium"
        )}
      >
        {ticket.descontaDoPacote
          ? "Este tempo desconta do pacote do cliente."
          : "Cortesia: este tempo não desconta do pacote."}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pendente}
        aria-label={
          ticket.descontaDoPacote
            ? "Marcar como cortesia, sem descontar do pacote do cliente"
            : "Voltar a descontar este tempo do pacote do cliente"
        }
        onClick={alternar}
      >
        {ticket.descontaDoPacote ? "Marcar como cortesia" : "Voltar a descontar"}
      </Button>
    </div>
  );
}

export function TicketTimeBlock({
  ticket,
  currentUserId,
  isOwner,
}: {
  ticket: TicketInterno;
  currentUserId: string;
  isOwner: boolean;
}) {
  const [minutos, setMinutos] = useState("");
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [lancando, startTransition] = useTransition();

  function iniciarTimer() {
    startTransition(async () => {
      const r = await startTicketTimerAction({ ticketId: ticket.id });
      if (r.error) {
        toast.error(r.error);
        return;
      }
      if (r.stoppedPrevious) {
        // Só existe um timer por pessoa. Se havia outro, ele foi fechado e
        // registrado: dizer isso evita a impressão de que a hora sumiu.
        toast.success(
          `Timer iniciado. O anterior (${r.stoppedPrevious.label}) foi parado e registrado com ${formatHoursMinutes(r.stoppedPrevious.durationMs)}.`
        );
      } else {
        toast.success("Timer iniciado.");
      }
    });
  }

  function lancarManual() {
    setErro(null);
    const formData = new FormData();
    formData.set("ticketId", ticket.id);
    formData.set("minutos", minutos);
    if (descricao.trim()) formData.set("descricao", descricao.trim());

    startTransition(async () => {
      const r = await apontarTempoTicketAction({}, formData);
      if (r.error) {
        setErro(r.error);
        return;
      }
      toast.success("Tempo apontado.");
      setMinutos("");
      setDescricao("");
    });
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
          Tempo
        </p>
        {ticket.tempoMs > 0 ? (
          <span className="text-xs text-muted-foreground">
            Total no chamado:{" "}
            <span className="font-medium text-foreground tabular-nums">
              {formatHoursMinutes(ticket.tempoMs)}
            </span>
          </span>
        ) : null}
      </div>

      {isOwner ? <ControleDesconto ticket={ticket} /> : null}

      {ticket.timerAtivo ? (
        <TimerRodando ticket={ticket} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Iniciar o timer neste chamado"
            disabled={lancando}
            onClick={iniciarTimer}
          >
            <Play data-icon="inline-start" />
            Iniciar timer
          </Button>
          <span className="text-xs text-muted-foreground">ou lance na mão:</span>
          <Input
            aria-label="Tempo em minutos"
            inputMode="numeric"
            placeholder="min"
            className="w-24"
            value={minutos}
            onChange={(e) => setMinutos(e.target.value)}
          />
          <Input
            aria-label="O que foi feito"
            placeholder="O que foi feito (opcional)"
            maxLength={500}
            className="min-w-40 flex-1"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={lancando || !minutos.trim()}
            onClick={lancarManual}
          >
            {lancando ? "Salvando..." : "Apontar"}
          </Button>
        </div>
      )}

      {erro ? <p className="text-sm text-destructive">{erro}</p> : null}

      {ticket.apontamentos.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border">
          {ticket.apontamentos.map((a) => (
            <LinhaApontamento
              key={a.id}
              apontamento={a}
              // A RLS decide de verdade (owner mexe em tudo, colaborador só no
              // dele). Aqui é só pra não mostrar botão que vai falhar.
              podeMexer={isOwner || a.userId === currentUserId}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
