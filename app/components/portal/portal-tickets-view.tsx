"use client";

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  abrirChamadoAction,
  cancelarChamadoAction,
  responderChamadoAction,
} from "@/lib/actions/portal-tickets";
import {
  getPortalDocumentUrlAction,
  revelarCredencialPortalAction,
} from "@/lib/actions/portal-extras";
import { formatHoursMinutes } from "@/lib/time-meta";
import { deriveClientHours, type ClientHours } from "@/lib/contracted-hours";
import {
  ticketStatusMeta,
  type PortalCredencialLiberada,
  type PortalDocumento,
  type PortalStatusProjeto,
  type PortalTicket,
  type PortalTicketsData,
} from "@/lib/portal-tickets-meta";

/**
 * Tela de suporte do cliente.
 *
 * Regra de composição: o chamado é o herói, o resto é contexto.
 * Quem abre isso é o cliente do cliente, no celular, com pressa e
 * provavelmente irritado, porque ninguém abre chamado feliz. Então: uma coluna
 * só, o botão de abrir chamado antes de qualquer outra coisa, status em
 * português de gente e nada de jargão interno.
 *
 * Ampliação (ops_0017): status do projeto/entregas, "o que você precisa
 * fazer" e documentos/credenciais liberadas, nessa ordem de prioridade
 * depois dos chamados. Regra de segurança aprendida num incidente real: NADA
 * aqui lê .length ou .map de um campo da RPC sem valor padrão. Se um bloco
 * vier vazio ou faltando, ele some da tela, o resto continua de pé.
 */

/**
 * Duração em linguagem de gente. O formatHoursMinutes do app devolve "0h35",
 * que num painel interno tudo bem, mas na tela do cliente lê mal: aqui vira
 * "35min". Acima de uma hora usa o formato curto ("1h20"), que é exatamente o
 * que se espera numa tela de cliente.
 */
function duracaoAmigavel(ms: number): string {
  const minutos = Math.round(ms / 60000);
  if (minutos < 60) return `${minutos}min`;
  return formatHoursMinutes(ms);
}

function tempoRelativo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const horas = Math.round(min / 60);
  if (horas < 24) return `há ${horas}h`;
  const dias = Math.round(horas / 24);
  if (dias === 1) return "ontem";
  if (dias < 30) return `há ${dias} dias`;
  const meses = Math.round(dias / 30);
  return `há ${meses} ${meses === 1 ? "mês" : "meses"}`;
}

/**
 * Horas do cliente, escrito PRA ELE ler.
 *
 * Existem dois saldos e esconder um deles é mentir por omissão: se ele tem 1h
 * mensal e comprou 3h extras, ver só "restam 0h40" some com as 3h que ele
 * pagou. Então: o pacote do mês aparece como pacote do mês, e as extras
 * aparecem separadas, com a informação de que não expiram.
 *
 * Mesma conta da tela interna (ops_client_hours_summary), sem jargão e sem
 * tom de cobrança. Sem nada cadastrado, o bloco some inteiro.
 */
function TiraHoras({ hours }: { hours: ClientHours }) {
  if (hours.empty) return null;

  const temMensal = hours.contractedHours !== null;
  const temExtra = hours.extraCreditedMs > 0;

  return (
    <div className={`${CARD} flex flex-col gap-3 p-4`}>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        {temMensal ? (
          <div className="flex flex-col">
            <span className="text-xs text-[#A5A5A0]">Pacote do mês</span>
            <span className="text-lg font-semibold text-[#141414]">
              {hours.contractedHours}h
            </span>
          </div>
        ) : null}

        {temMensal ? (
          <div className="flex flex-col">
            <span className="text-xs text-[#A5A5A0]">
              {hours.overMonthlyMs > 0 ? "Usado além do pacote" : "Ainda no pacote deste mês"}
            </span>
            <span
              className={
                "text-lg font-semibold " +
                (hours.overLimit ? "text-[#B3261E]" : "text-[#2C5733]")
              }
            >
              {hours.overMonthlyMs > 0
                ? duracaoAmigavel(hours.overMonthlyMs)
                : duracaoAmigavel(hours.monthlyRemainingMs)}
            </span>
          </div>
        ) : null}

        {temExtra ? (
          <div className="flex flex-col">
            <span className="text-xs text-[#A5A5A0]">Horas extras disponíveis</span>
            <span className="text-lg font-semibold text-[#2C5733]">
              {duracaoAmigavel(hours.extraBalanceMs)}
            </span>
          </div>
        ) : null}
      </div>

      <p className="text-xs text-[#6B6B70]">
        {temExtra && temMensal
          ? "O pacote do mês se renova no dia 1. As horas extras não expiram e só começam a ser usadas quando o pacote do mês acaba."
          : temExtra
            ? "Suas horas extras não expiram: ficam disponíveis até serem usadas."
            : "O pacote do mês se renova no dia 1."}
      </p>
    </div>
  );
}

const CARD = "rounded-2xl border border-[#E5E5DF] bg-white";
const INPUT =
  "w-full rounded-xl border border-[#E5E5DF] bg-white px-3.5 py-2.5 text-[15px] text-[#141414] outline-none placeholder:text-[#A5A5A0] focus:border-[#F59E0B] focus:ring-3 focus:ring-[#F59E0B]/25";
// min-h-11 (44px) nas duas constantes: o portal é lido no celular do cliente,
// e ele não tem o Button do design system pra herdar a regra. Sem breakpoint
// de propósito, diferente do app: aqui a tela é sempre estreita.
const BOTAO_PRIMARIO =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-[#141414] px-4 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-[#232320] disabled:opacity-60";
const BOTAO_LINK =
  "inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-[#141414] underline decoration-[#E5E5DF] underline-offset-2 hover:decoration-[#141414] disabled:opacity-60";

function Aviso({ state }: { state: { error?: string; success?: string } }) {
  if (!state.error && !state.success) return null;
  return (
    <p
      className={
        "rounded-xl px-3 py-2 text-sm " +
        (state.error ? "bg-[#FDECEC] text-[#8A1C1C]" : "bg-[#E2EFE4] text-[#2C5733]")
      }
    >
      {state.error ?? state.success}
    </p>
  );
}

function FormNovoChamado({ token, onPronto }: { token: string; onPronto: () => void }) {
  const [state, action, pending] = useActionState(abrirChamadoAction, {});

  // Deu certo: mostra o "chamado aberto" por um instante e fecha o formulário
  // sozinho, pra pessoa ver o chamado dela já na lista. Em useEffect e não no
  // corpo do componente, senão agendaria um timer a cada render.
  useEffect(() => {
    if (!state.success) return;
    const t = setTimeout(onPronto, 1200);
    return () => clearTimeout(t);
  }, [state.success, onPronto]);

  return (
    <form action={action} className={`${CARD} flex flex-col gap-3 p-4`}>
      <input type="hidden" name="token" value={token} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="title" className="text-sm font-medium text-[#141414]">
          O que está acontecendo?
        </label>
        <input
          id="title"
          name="title"
          required
          maxLength={160}
          autoFocus
          placeholder="Ex: o robô parou de responder no WhatsApp"
          className={INPUT}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className="text-sm font-medium text-[#141414]">
          Quer detalhar? <span className="font-normal text-[#A5A5A0]">(opcional)</span>
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={4000}
          placeholder="Desde quando acontece, o que você já tentou, print do erro..."
          className={INPUT + " resize-y"}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="openedBy" className="text-sm font-medium text-[#141414]">
          Seu nome <span className="font-normal text-[#A5A5A0]">(opcional)</span>
        </label>
        <input id="openedBy" name="openedBy" maxLength={120} placeholder="Ana" className={INPUT} />
      </div>
      <Aviso state={state} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={BOTAO_PRIMARIO}>
          {pending ? "Enviando..." : "Abrir chamado"}
        </button>
        <button
          type="button"
          onClick={onPronto}
          className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 text-[15px] text-[#6B6B70] hover:text-[#141414]"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormResposta({ token, ticketId }: { token: string; ticketId: string }) {
  const [state, action, pending] = useActionState(responderChamadoAction, {});

  return (
    <form action={action} className="flex flex-col gap-2 pt-1">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="ticketId" value={ticketId} />
      <textarea
        name="body"
        rows={3}
        required
        maxLength={4000}
        placeholder="Escreva uma mensagem..."
        className={INPUT + " resize-y"}
      />
      <Aviso state={state} />
      <button type="submit" disabled={pending} className={BOTAO_PRIMARIO + " self-start"}>
        {pending ? "Enviando..." : "Enviar"}
      </button>
    </form>
  );
}

/** Cliente cancela o próprio chamado (ex.: resolveu sozinho). Nunca apaga. */
function BotaoCancelarChamado({ token, ticketId }: { token: string; ticketId: string }) {
  const [state, action, pending] = useActionState(cancelarChamadoAction, {});
  const [confirmando, setConfirmando] = useState(false);

  if (state.success) return null;

  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        className="inline-flex min-h-11 items-center self-start text-xs text-[#A5A5A0] underline decoration-[#E5E5DF] underline-offset-2 hover:text-[#6B6B70]"
      >
        Cancelar chamado
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-2 rounded-xl bg-[#F4F4F0] p-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="ticketId" value={ticketId} />
      <p className="text-xs text-[#3A3A38]">Cancelar este chamado? Não pode ser desfeito.</p>
      <Aviso state={state} />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setConfirmando(false)}
          className="inline-flex min-h-11 items-center text-xs text-[#6B6B70] hover:text-[#141414]"
        >
          Voltar
        </button>
        <button type="submit" disabled={pending} className={BOTAO_LINK}>
          {pending ? "Cancelando..." : "Confirmar cancelamento"}
        </button>
      </div>
    </form>
  );
}

function CardChamado({ ticket, token }: { ticket: PortalTicket; token: string }) {
  const [aberto, setAberto] = useState(false);
  const status = ticketStatusMeta(ticket.status);
  const temTempo = ticket.tempo_ms > 0;
  const mensagens = ticket.mensagens ?? [];
  const encerrado = ticket.status === "resolvido" || ticket.status === "cancelado";

  return (
    <div className={CARD}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className="flex w-full flex-col gap-2 p-4 text-left"
        aria-expanded={aberto}
      >
        <div className="flex items-start justify-between gap-3">
          <span className="text-[15px] leading-snug font-medium text-[#141414]">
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
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A5A5A0]">
          <span>{tempoRelativo(ticket.created_at)}</span>
          {temTempo ? (
            <>
              <span aria-hidden="true">·</span>
              {/* O "resolvido em 1h20" que prova o valor do trabalho. */}
              <span className="font-medium text-[#7A4B06]">
                {ticket.status === "resolvido"
                  ? `resolvido em ${duracaoAmigavel(ticket.tempo_ms)}`
                  : `${duracaoAmigavel(ticket.tempo_ms)} até aqui`}
              </span>
            </>
          ) : null}
          {ticket.source === "automacao" ? (
            <>
              <span aria-hidden="true">·</span>
              <span>detectado automaticamente</span>
            </>
          ) : null}
          {/* ops_0025: chamado aberto pela equipe agora aparece aqui. Dizer
              QUEM abriu evita o susto de ver na lista algo que ele não pediu. */}
          {ticket.source === "interno" ? (
            <>
              <span aria-hidden="true">·</span>
              <span>aberto pela nossa equipe</span>
            </>
          ) : null}
          {mensagens.length > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {mensagens.length} {mensagens.length === 1 ? "mensagem" : "mensagens"}
              </span>
            </>
          ) : null}
        </div>
      </button>

      {aberto ? (
        <div className="flex flex-col gap-3 border-t border-[#EFEFEA] px-4 pt-3 pb-4">
          {ticket.source === "interno" ? (
            <p className="rounded-xl bg-[#F4F4F0] px-3.5 py-2.5 text-sm text-[#6B6B70]">
              Este atendimento foi aberto pela nossa equipe e aparece aqui porque
              o tempo dele entra nas suas horas.
            </p>
          ) : null}

          {ticket.description ? (
            <p className="text-sm leading-relaxed whitespace-pre-line text-[#3A3A38]">
              {ticket.description}
            </p>
          ) : null}

          {mensagens.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {mensagens.map((m, i) => (
                <li
                  key={i}
                  className={
                    "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm " +
                    (m.autor === "equipe"
                      ? "self-start bg-[#F4F4F0] text-[#232320]"
                      : "self-end bg-[#FDF0D8] text-[#3B2606]")
                  }
                >
                  <span className="mb-0.5 block text-xs text-[#A5A5A0]">
                    {m.autor === "equipe" ? "Equipe" : (m.nome ?? "Você")} ·{" "}
                    {tempoRelativo(m.em)}
                  </span>
                  <span className="whitespace-pre-line">{m.texto}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {/* Chamado interno é o registro de um trabalho que a equipe fez por
              conta própria: o cliente enxerga (porque consome o pacote dele),
              mas não responde nem cancela. A trava de verdade está nas RPCs
              (ops_0025); aqui é só não oferecer o que o banco vai recusar. */}
          {!encerrado && ticket.source !== "interno" ? (
            <>
              <FormResposta token={token} ticketId={ticket.id} />
              <BotaoCancelarChamado token={token} ticketId={ticket.id} />
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// O que você precisa fazer (ampliação ops_0017)
// ---------------------------------------------------------------------------

function SecaoOQueFazer({ itens }: { itens: { nome: string }[] }) {
  if (itens.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-xs font-semibold tracking-wider text-[#8A3B10] uppercase">
        O que você precisa fazer
      </h2>
      <ul className="flex flex-col divide-y divide-[#F3D9A6] rounded-2xl border border-[#F3D9A6] bg-[#FDF6E7]">
        {itens.map((item, i) => (
          <li key={i} className="flex items-start gap-2.5 px-4 py-3 text-sm text-[#3B2606]">
            <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#C1502E]" />
            {item.nome}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Status do projeto e entregas (resgate da antiga ops_portal_data)
// ---------------------------------------------------------------------------

function BarraProgresso({ percent }: { percent: number }) {
  const seguro = Number.isFinite(percent) ? Math.min(100, Math.max(0, Math.round(percent))) : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EFEFEA]">
        <div
          className="h-full rounded-full bg-[#F59E0B] transition-all"
          style={{ width: `${seguro}%` }}
        />
      </div>
      <span className="text-xs font-medium text-[#A5A5A0]">{seguro}%</span>
    </div>
  );
}

function SecaoStatusProjeto({ status }: { status: PortalStatusProjeto | null | undefined }) {
  if (!status) return null;
  const entregas = status.entregas ?? [];
  const tarefas = status.tarefas ?? [];
  const temConteudo = Boolean(status.label) || entregas.length > 0 || tarefas.length > 0;
  if (!temConteudo) return null;

  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-xs font-semibold tracking-wider text-[#6B6B70] uppercase">
        Status do projeto
      </h2>
      <div className={`${CARD} flex flex-col gap-3 p-4`}>
        {status.label ? (
          <span className="inline-flex w-fit items-center rounded-full bg-[#EFEFEA] px-2.5 py-1 text-xs font-medium text-[#3A3A38]">
            {status.label}
          </span>
        ) : null}
        <BarraProgresso percent={status.progress_percent} />
      </div>
      {entregas.length > 0 ? (
        <ul className={`${CARD} flex flex-col divide-y divide-[#EFEFEA]`}>
          {entregas.map((e, i) => (
            <li key={i} className="flex items-center gap-2.5 px-4 py-3 text-sm text-[#3A3A38]">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[#F59E0B]" />
              {e.nome}
            </li>
          ))}
        </ul>
      ) : null}
      {tarefas.length > 0 ? (
        <ul className={`${CARD} flex flex-col divide-y divide-[#EFEFEA]`}>
          {tarefas.map((t, i) => (
            <li
              key={i}
              className="flex items-center justify-between gap-2.5 px-4 py-3 text-sm text-[#3A3A38]"
            >
              <span className="truncate">{t.titulo}</span>
              {t.status_nome ? (
                <span className="shrink-0 rounded-full bg-[#EFEFEA] px-2 py-0.5 text-xs text-[#6B6B70]">
                  {t.status_nome}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Documentos e credenciais liberadas (ampliação ops_0017)
// ---------------------------------------------------------------------------

function LinhaDocumento({ documento }: { documento: PortalDocumento }) {
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function baixar() {
    setErro(null);
    startTransition(async () => {
      const result = await getPortalDocumentUrlAction({
        caminho: documento.caminho,
        nome: documento.nome,
      });
      if (result.error || !result.url) {
        setErro(result.error ?? "Erro ao gerar o link.");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  return (
    <li className="flex flex-col gap-1 px-4 py-3">
      <div className="flex items-center gap-2.5">
        <span className="min-w-0 flex-1 truncate text-sm text-[#3A3A38]">{documento.nome}</span>
        <button type="button" disabled={isPending} onClick={baixar} className={BOTAO_LINK}>
          {isPending ? "Abrindo..." : "Baixar"}
        </button>
      </div>
      {erro ? <span className="text-xs text-[#8A1C1C]">{erro}</span> : null}
    </li>
  );
}

/**
 * Credencial revelada UMA POR VEZ, sob clique explícito. Cada clique em
 * "Revelar" já ficou logado no banco antes da resposta chegar aqui (dentro
 * de ops_portal_credential_reveal) e já disparou aviso no WhatsApp pra
 * equipe. Some sozinha depois de 30s, mesmo padrão do Cofre interno
 * (components/cofre/reveal-secret.tsx).
 */
function LinhaCredencial({
  token,
  credencial,
}: {
  token: string;
  credencial: PortalCredencialLiberada;
}) {
  const [segredo, setSegredo] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const hideTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  function limparTimers() {
    if (hideTimeout.current) clearTimeout(hideTimeout.current);
    if (tickInterval.current) clearInterval(tickInterval.current);
    hideTimeout.current = null;
    tickInterval.current = null;
  }
  useEffect(() => limparTimers, []);

  function esconder() {
    limparTimers();
    setSegredo(null);
    setSecondsLeft(0);
  }

  function revelar() {
    setErro(null);
    startTransition(async () => {
      const result = await revelarCredencialPortalAction({
        token,
        credentialId: credencial.id,
      });
      if (result.error || !result.credencial) {
        setErro(result.error ?? "Não foi possível revelar agora.");
        return;
      }
      limparTimers();
      setSegredo(result.credencial.segredo);
      setSecondsLeft(30);
      tickInterval.current = setInterval(() => {
        setSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
      }, 1000);
      hideTimeout.current = setTimeout(esconder, 30_000);
    });
  }

  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex items-center gap-2.5">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium text-[#141414]">
            {credencial.rotulo || credencial.ferramenta}
          </span>
          {credencial.usuario ? (
            <span className="truncate text-xs text-[#A5A5A0]">{credencial.usuario}</span>
          ) : null}
        </div>
        {segredo !== null ? (
          <button type="button" onClick={esconder} className={BOTAO_LINK}>
            Esconder ({secondsLeft}s)
          </button>
        ) : (
          <button type="button" disabled={isPending} onClick={revelar} className={BOTAO_LINK}>
            {isPending ? "Revelando..." : "Revelar"}
          </button>
        )}
      </div>
      {segredo !== null ? (
        <code className="break-all rounded-lg bg-[#F4F4F0] px-3 py-2 text-xs text-[#141414]">
          {segredo}
        </code>
      ) : null}
      {erro ? <span className="text-xs text-[#8A1C1C]">{erro}</span> : null}
    </li>
  );
}

function SecaoDocumentosCredenciais({
  token,
  documentos,
  credenciais,
}: {
  token: string;
  documentos: PortalDocumento[];
  credenciais: PortalCredencialLiberada[];
}) {
  if (documentos.length === 0 && credenciais.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-xs font-semibold tracking-wider text-[#6B6B70] uppercase">
        Documentos e acessos
      </h2>
      {documentos.length > 0 ? (
        <ul className={`${CARD} flex flex-col divide-y divide-[#EFEFEA]`}>
          {documentos.map((d) => (
            <LinhaDocumento key={d.id} documento={d} />
          ))}
        </ul>
      ) : null}
      {credenciais.length > 0 ? (
        <ul className={`${CARD} flex flex-col divide-y divide-[#EFEFEA]`}>
          {credenciais.map((c) => (
            <LinhaCredencial key={c.id} token={token} credencial={c} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------

export function PortalTicketsView({
  token,
  data,
}: {
  token: string;
  data: PortalTicketsData;
}) {
  const [abrindo, setAbrindo] = useState(false);
  // Referência estável: o formulário usa isso numa dependência de effect, e uma
  // função nova a cada render reagendaria o timer de fechamento à toa.
  const fechaFormulario = useCallback(() => setAbrindo(false), []);

  // Blindagem: nada aqui confia que a RPC devolveu a chave. Cliente sem
  // nenhuma entrega, documento ou credencial liberada é o caso mais comum
  // (todo cliente novo), não uma exceção.
  const tickets = data.tickets ?? [];
  const abertos = tickets.filter((t) => t.status !== "resolvido" && t.status !== "cancelado");
  const resolvidos = tickets.filter((t) => t.status === "resolvido");
  const cancelados = tickets.filter((t) => t.status === "cancelado");
  const oQueFazer = data.o_que_fazer ?? [];
  const documentos = data.documentos ?? [];
  const credenciais = data.credenciais ?? [];

  return (
    <div className="flex flex-col gap-6">
      {/* Herói: abrir chamado vem antes de qualquer outra coisa. */}
      <section className="flex flex-col gap-3">
        {abrindo ? (
          <FormNovoChamado token={token} onPronto={fechaFormulario} />
        ) : (
          <button type="button" onClick={() => setAbrindo(true)} className={BOTAO_PRIMARIO}>
            Abrir chamado
          </button>
        )}
      </section>

      {tickets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5E5DF] bg-white/60 px-5 py-10 text-center">
          <p className="text-sm text-[#6B6B70]">
            Nenhum chamado por aqui ainda. Se algo parar de funcionar, é só abrir.
          </p>
        </div>
      ) : null}

      <TiraHoras
        hours={deriveClientHours({
          contratadas_mes: data.horas_contratadas_mes ?? null,
          consumidas_mes_ms: data.horas_consumidas_mes_ms ?? 0,
          extra_creditadas_ms: data.horas_extra_creditadas_ms ?? 0,
          extra_consumidas_ms: 0,
          extra_saldo_ms: data.horas_extra_saldo_ms ?? 0,
        })}
      />

      {abertos.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-xs font-semibold tracking-wider text-[#6B6B70] uppercase">
            Em aberto
          </h2>
          {abertos.map((t) => (
            <CardChamado key={t.id} ticket={t} token={token} />
          ))}
        </section>
      ) : null}

      {resolvidos.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-xs font-semibold tracking-wider text-[#6B6B70] uppercase">
            Resolvidos
          </h2>
          {resolvidos.map((t) => (
            <CardChamado key={t.id} ticket={t} token={token} />
          ))}
        </section>
      ) : null}

      {cancelados.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-xs font-semibold tracking-wider text-[#6B6B70] uppercase">
            Cancelados
          </h2>
          {cancelados.map((t) => (
            <CardChamado key={t.id} ticket={t} token={token} />
          ))}
        </section>
      ) : null}

      {/* Contexto, nessa ordem de prioridade: o que fazer (acionável) antes de
          status/entregas (informativo) antes de documentos/credenciais
          (referência, menor frequência de uso). */}
      <SecaoOQueFazer itens={oQueFazer} />
      <SecaoStatusProjeto status={data.status_projeto} />
      <SecaoDocumentosCredenciais token={token} documentos={documentos} credenciais={credenciais} />

      <p className="text-center text-xs text-[#A5A5A0]">
        {formatHoursMinutes(data.horas_total_ms ?? 0)} de trabalho registrado nesta conta
      </p>
    </div>
  );
}
