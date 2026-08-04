/**
 * Tipos e rótulos da aba de Chamados vista pelo cliente.
 *
 * Tudo aqui é o que a RPC ops_portal_tickets devolve. Ela é SECURITY DEFINER e
 * já filtra pelo token, então nada neste arquivo carrega id de usuário, valor
 * em R$ ou nome de responsável interno: o que o cliente não pode ver não chega
 * nem até aqui.
 */

export type PortalTicketAuthor = "cliente" | "equipe";

export type PortalTicketMessage = {
  autor: PortalTicketAuthor;
  nome: string | null;
  texto: string;
  em: string;
};

export type PortalTicketStatus =
  | "aberto"
  | "em_andamento"
  | "aguardando_cliente"
  | "resolvido"
  | "cancelado";

export type PortalTicket = {
  id: string;
  title: string;
  description: string | null;
  status: PortalTicketStatus;
  source: "cliente" | "automacao" | "interno";
  created_at: string;
  resolved_at: string | null;
  /** Soma das horas apontadas neste chamado. Só o total, sem detalhe de sessão. */
  tempo_ms: number;
  mensagens: PortalTicketMessage[];
};

export type PortalStatusProjeto = {
  label: string;
  progress_percent: number;
  entregas: { nome: string }[];
  tarefas: {
    titulo: string;
    status_nome: string | null;
    prioridade: string;
    prazo: string | null;
  }[];
};

export type PortalDocumento = {
  id: string;
  nome: string;
  tamanho: number | null;
  em: string;
  caminho: string;
};

export type PortalCredencialLiberada = {
  id: string;
  ferramenta: string;
  rotulo: string | null;
  usuario: string | null;
};

export type PortalTicketsData = {
  client_name: string;
  tickets: PortalTicket[];
  horas_total_ms: number;
  /**
   * Horas contratadas/mês e consumo do mês corrente (pedido 1b, rodada 9).
   * Opcionais de propósito: RPC antiga (antes do ops_0021) não devolvia essas
   * chaves, então o frontend precisa tolerar ausência sem quebrar.
   */
  horas_contratadas_mes?: number | null;
  horas_consumidas_mes_ms?: number;
  /**
   * Horas EXTRAS avulsas (ops_0024). Também opcionais: a RPC antiga não
   * devolvia estas chaves, e o portal precisa tolerar a ausência sem quebrar.
   * Extra não expira, diferente do pacote mensal.
   */
  horas_extra_saldo_ms?: number;
  horas_extra_creditadas_ms?: number;
  status_projeto: PortalStatusProjeto;
  o_que_fazer: { nome: string }[];
  documentos: PortalDocumento[];
  credenciais: PortalCredencialLiberada[];
};

/**
 * Rótulo e cor de cada status, na linguagem do cliente.
 * "aberto" vira "Recebido" de propósito: quem abriu chamado quer saber que
 * chegou, não o nome interno da coluna.
 */
export const TICKET_STATUS_META: Record<
  PortalTicketStatus,
  { label: string; className: string }
> = {
  aberto: {
    label: "Recebido",
    className: "bg-[#EFEFEA] text-[#3A3A38]",
  },
  em_andamento: {
    label: "Em andamento",
    className: "bg-[#FDF0D8] text-[#7A4B06]",
  },
  aguardando_cliente: {
    label: "Aguardando você",
    className: "bg-[#FBE3D2] text-[#8A3B10]",
  },
  resolvido: {
    label: "Resolvido",
    className: "bg-[#E2EFE4] text-[#2C5733]",
  },
  cancelado: {
    label: "Cancelado",
    className: "bg-[#EFEFEA] text-[#6B6B70]",
  },
};

export function ticketStatusMeta(status: string) {
  return (
    TICKET_STATUS_META[status as PortalTicketStatus] ?? {
      label: status,
      className: "bg-[#EFEFEA] text-[#3A3A38]",
    }
  );
}

/** Mensagens de erro das RPCs traduzidas para o cliente. */
export function traduzErroChamado(mensagem: string): string {
  if (mensagem.includes("link_invalido")) {
    return "Este link não é mais válido. Peça um novo para quem enviou.";
  }
  if (mensagem.includes("titulo_obrigatorio")) {
    return "Escreva um resumo do que está acontecendo.";
  }
  if (mensagem.includes("titulo_longo")) {
    return "O resumo ficou muito longo. Tente encurtar.";
  }
  if (mensagem.includes("descricao_longa") || mensagem.includes("mensagem_longa")) {
    return "O texto ficou muito longo. Tente encurtar.";
  }
  if (mensagem.includes("teto_atingido")) {
    return "Você já tem muitos chamados em aberto. Vamos resolver os atuais antes de abrir outro.";
  }
  if (mensagem.includes("muitos_chamados")) {
    return "Você abriu vários chamados agora há pouco. Espere um pouco antes de abrir outro.";
  }
  if (mensagem.includes("muitas_mensagens")) {
    return "Muitas mensagens seguidas. Espere um pouco antes de enviar outra.";
  }
  if (mensagem.includes("mensagem_vazia")) {
    return "Escreva a mensagem antes de enviar.";
  }
  if (mensagem.includes("chamado_invalido")) {
    return "Chamado não encontrado.";
  }
  if (mensagem.includes("ja_encerrado")) {
    return "Este chamado já foi encerrado.";
  }
  return "Não foi possível concluir agora. Tente de novo em instantes.";
}

/** Mensagens de erro de ops_portal_credential_reveal traduzidas para o cliente. */
export function traduzErroCredencialPortal(mensagem: string): string {
  if (mensagem.includes("link_invalido")) {
    return "Este link não é mais válido. Peça um novo para quem enviou.";
  }
  if (mensagem.includes("sem_acesso")) {
    return "Esta credencial não está liberada para você.";
  }
  if (mensagem.includes("muitas_revelacoes")) {
    return "Muitas revelações seguidas. Espere um pouco antes de tentar de novo.";
  }
  if (mensagem.includes("credencial_nao_encontrada")) {
    return "Credencial não encontrada.";
  }
  return "Não foi possível revelar agora. Tente de novo em instantes.";
}
