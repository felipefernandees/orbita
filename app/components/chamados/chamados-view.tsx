"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Ban, Trash2 } from "lucide-react";
import {
  apagarChamadoAction,
  getTicketRemovalImpactAction,
  mudarStatusTicketAction,
  responderTicketAction,
  type TicketRemovalImpact,
} from "@/lib/actions/tickets";
import { formatHoursMinutes } from "@/lib/time-meta";
import { formatDateTime } from "@/lib/format";
import { ticketStatusMeta } from "@/lib/portal-tickets-meta";
import { TicketTimeBlock } from "@/components/chamados/ticket-time-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export type TicketInterno = {
  id: string;
  client_id: string;
  clientName: string;
  title: string;
  description: string | null;
  status: string;
  source: string;
  /** Se o tempo deste chamado consome o pacote de horas do cliente (ops_0025). */
  descontaDoPacote: boolean;
  opened_by_name: string | null;
  created_at: string;
  /** Soma dos apontamentos JÁ terminados. Timer rodando não entra. */
  tempoMs: number;
  apontamentos: {
    id: string;
    userId: string;
    userName: string;
    description: string | null;
    startedAt: string;
    durationMs: number;
  }[];
  /** Timer aberto neste chamado, se houver (ended_at nulo no banco). */
  timerAtivo: { entryId: string; startedAt: string; userId: string } | null;
  mensagens: {
    autor: "cliente" | "equipe";
    nome: string | null;
    texto: string;
    em: string;
  }[];
};

const PROXIMOS_STATUS = [
  { value: "aberto", label: "Reabrir" },
  { value: "em_andamento", label: "Em andamento" },
  { value: "aguardando_cliente", label: "Aguardando cliente" },
  { value: "resolvido", label: "Resolver" },
];

function Aviso({ state }: { state: { error?: string; success?: string } }) {
  if (!state.error && !state.success) return null;
  return (
    <p className={"text-sm " + (state.error ? "text-destructive" : "text-brand")}>
      {state.error ?? state.success}
    </p>
  );
}

/**
 * Apagar de vez, pra engano e duplicado (pedido 2b, rodada 9). NUNCA apaga
 * hora lançada em silêncio: se houver tempo apontado, o botão de confirmar
 * some e o texto explica pra usar Cancelar em vez de apagar. Mensagens são
 * só informadas (não travam), porque não são base de cobrança.
 */
function ApagarChamadoDialog({ ticket }: { ticket: TicketInterno }) {
  const [open, setOpen] = useState(false);
  const [impact, setImpact] = useState<TicketRemovalImpact | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [isPending, setIsPending] = useState(false);

  useEffect(() => {
    if (!open) {
      setImpact(null);
      return;
    }
    setLoadingImpact(true);
    getTicketRemovalImpactAction(ticket.id).then((result) => {
      if (result.error) toast.error(result.error);
      else setImpact(result.impact ?? null);
      setLoadingImpact(false);
    });
  }, [open, ticket.id]);

  async function confirmar() {
    setIsPending(true);
    const result = await apagarChamadoAction(ticket.id);
    setIsPending(false);
    if (result.error) toast.error(result.error);
    else {
      toast.success(result.success ?? "Chamado apagado.");
      setOpen(false);
    }
  }

  const temTempo = (impact?.timeEntriesCount ?? 0) > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            title="Apagar chamado"
            aria-label="Apagar chamado"
          >
            <Trash2 />
          </Button>
        }
      />
      <DialogContent className="max-w-sm sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Apagar &quot;{ticket.title}&quot;?</DialogTitle>
          <DialogDescription>
            Some de vez, inclusive a conversa. Serve pra engano e duplicado.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
          {loadingImpact ? (
            <span className="text-muted-foreground">Calculando impacto...</span>
          ) : impact ? (
            temTempo ? (
              <span className="text-destructive">
                Tem <strong>{formatHoursMinutes(impact.totalDurationMs)}</strong> apontados em{" "}
                {impact.timeEntriesCount} registro(s), que servem de base de cobrança. Não dá pra
                apagar. Use Cancelar em vez de apagar.
              </span>
            ) : impact.messagesCount > 0 ? (
              <span className="text-muted-foreground">
                Sem tempo apontado. Tem {impact.messagesCount}{" "}
                {impact.messagesCount === 1 ? "mensagem" : "mensagens"} na conversa, que somem
                junto.
              </span>
            ) : (
              <span className="text-muted-foreground">Sem tempo apontado nem mensagens.</span>
            )
          ) : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={confirmar}
            disabled={isPending || loadingImpact || temTempo}
          >
            {isPending ? "Apagando..." : "Apagar de vez"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Cancelar direto, sem diálogo: é a ação que preserva (nunca apaga nada),
 * então pode ser mais leve que apagar de propósito - um clique só, feedback
 * por toast. Fica visível no cartão sem precisar expandir: ação escondida
 * atrás de expandir é o mesmo erro do botão de remover membro.
 */
function CancelarChamadoButton({ ticket }: { ticket: TicketInterno }) {
  const [isPending, startTransition] = useTransition();

  function cancelar() {
    startTransition(async () => {
      const result = await mudarStatusTicketAction({ ticketId: ticket.id, status: "cancelado" });
      if (result.error) toast.error(result.error);
      else toast.success(result.success ?? "Chamado cancelado.");
    });
  }

  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
      title="Cancelar chamado"
      aria-label="Cancelar chamado"
      disabled={isPending}
      onClick={cancelar}
    >
      <Ban />
    </Button>
  );
}

function Detalhe({
  ticket,
  currentUserId,
  isOwner,
}: {
  ticket: TicketInterno;
  currentUserId: string;
  isOwner: boolean;
}) {
  const [respostaState, responder, respondendo] = useActionState(responderTicketAction, {});
  const [statusErro, setStatusErro] = useState<string | null>(null);

  async function mudarStatus(status: string) {
    const r = await mudarStatusTicketAction({ ticketId: ticket.id, status });
    setStatusErro(r.error ?? null);
  }

  return (
    <div className="flex flex-col gap-4 border-t border-border px-4 pt-4 pb-4">
      {ticket.description ? (
        <p className="text-sm whitespace-pre-line text-muted-foreground">{ticket.description}</p>
      ) : null}

      {ticket.mensagens.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {ticket.mensagens.map((m, i) => (
            <li
              key={i}
              className={
                "max-w-[85%] rounded-xl px-3 py-2 text-sm " +
                (m.autor === "equipe"
                  ? "self-end bg-secondary text-secondary-foreground"
                  : "self-start bg-muted text-foreground")
              }
            >
              <span className="mb-0.5 block text-xs text-muted-foreground">
                {m.autor === "equipe" ? (m.nome ?? "Equipe") : (m.nome ?? "Cliente")} ·{" "}
                {formatDateTime(m.em)}
              </span>
              <span className="whitespace-pre-line">{m.texto}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {ticket.status !== "resolvido" && ticket.status !== "cancelado" ? (
        <form action={responder} className="flex flex-col gap-2">
          <input type="hidden" name="ticketId" value={ticket.id} />
          <textarea
            name="body"
            rows={3}
            required
            maxLength={4000}
            placeholder="Responder ao cliente..."
            className="w-full resize-y rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Aviso state={respostaState} />
          <Button type="submit" size="sm" disabled={respondendo} className="self-start">
            {respondendo ? "Enviando..." : "Responder"}
          </Button>
        </form>
      ) : null}

      <TicketTimeBlock ticket={ticket} currentUserId={currentUserId} isOwner={isOwner} />

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
          Status
        </p>
        <div className="flex flex-wrap gap-2">
          {PROXIMOS_STATUS.filter((s) => s.value !== ticket.status).map((s) => (
            <Button
              key={s.value}
              size="sm"
              variant={s.value === "resolvido" ? "default" : "outline"}
              onClick={() => mudarStatus(s.value)}
            >
              {s.label}
            </Button>
          ))}
        </div>
        {statusErro ? <p className="text-sm text-destructive">{statusErro}</p> : null}
      </div>
    </div>
  );
}

function CardTicket({
  ticket,
  currentUserId,
  isOwner,
}: {
  ticket: TicketInterno;
  currentUserId: string;
  isOwner: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const status = ticketStatusMeta(ticket.status);
  const encerrado = ticket.status === "resolvido" || ticket.status === "cancelado";

  return (
    <Card className="overflow-hidden p-0">
      {/* Cancelar/Apagar ficam FORA do botão de expandir, de propósito: uma
          ação sempre visível não pode depender de descoberta (clicar pra
          expandir). Div + button irmãos, não button aninhado em button. */}
      <div className="flex items-start gap-1 p-4">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="flex flex-1 flex-col gap-1.5 text-left"
          aria-expanded={aberto}
        >
          <div className="flex items-start justify-between gap-3">
            <span className="flex flex-wrap items-center gap-1.5 text-sm leading-snug font-medium">
              {ticket.source === "interno" ? (
                <Badge variant="outline" className="border-brand/40 text-brand">
                  Interno
                </Badge>
              ) : null}
              {ticket.title}
            </span>
            <span
              className={
                "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap " +
                status.className
              }
            >
              {status.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="font-medium text-foreground/70">{ticket.clientName}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateTime(ticket.created_at)}</span>
            {ticket.tempoMs > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-brand">{formatHoursMinutes(ticket.tempoMs)}</span>
              </>
            ) : null}
            {ticket.source === "automacao" ? (
              <>
                <span aria-hidden="true">·</span>
                <span>automação</span>
              </>
            ) : null}
            {ticket.opened_by_name ? (
              <>
                <span aria-hidden="true">·</span>
                <span>por {ticket.opened_by_name}</span>
              </>
            ) : null}
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
          {!encerrado ? <CancelarChamadoButton ticket={ticket} /> : null}
          <ApagarChamadoDialog ticket={ticket} />
        </div>
      </div>
      {aberto ? (
        <Detalhe ticket={ticket} currentUserId={currentUserId} isOwner={isOwner} />
      ) : null}
    </Card>
  );
}

export function ChamadosView({
  tickets,
  currentUserId,
  isOwner,
}: {
  tickets: TicketInterno[];
  currentUserId: string;
  isOwner: boolean;
}) {
  const abertos = tickets.filter((t) => t.status !== "resolvido" && t.status !== "cancelado");
  const resolvidos = tickets.filter((t) => t.status === "resolvido");
  const cancelados = tickets.filter((t) => t.status === "cancelado");

  if (tickets.length === 0) {
    return (
      <Card className="p-10 text-center">
        <p className="text-sm text-muted-foreground">
          Nenhum chamado ainda. Eles chegam pelo portal do cliente.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {abertos.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Em aberto · {abertos.length}
          </h2>
          {abertos.map((t) => (
            <CardTicket key={t.id} ticket={t} currentUserId={currentUserId} isOwner={isOwner} />
          ))}
        </section>
      ) : null}

      {resolvidos.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Resolvidos · {resolvidos.length}
          </h2>
          {resolvidos.map((t) => (
            <CardTicket key={t.id} ticket={t} currentUserId={currentUserId} isOwner={isOwner} />
          ))}
        </section>
      ) : null}

      {cancelados.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Cancelados · {cancelados.length}
          </h2>
          {cancelados.map((t) => (
            <CardTicket key={t.id} ticket={t} currentUserId={currentUserId} isOwner={isOwner} />
          ))}
        </section>
      ) : null}
    </div>
  );
}
