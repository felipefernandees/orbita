/**
 * Os tipos de notificação que dá pra ligar e desligar.
 *
 * Um lugar só, compartilhado pelo disparo (servidor) e pelas duas telas de
 * preferência (sino da equipe e cartão do portal). Se um tipo novo nascer e
 * não entrar aqui, ele simplesmente não aparece pra ninguém desligar, que é o
 * jeito de descobrir o esquecimento na hora certa.
 *
 * A chave viaja pro banco (ops_notification_prefs.kind), então NUNCA renomear
 * uma chave existente sem migrar as linhas: renomear faria todo mundo que
 * desligou voltar a receber.
 */

export const EQUIPE_KINDS = [
  {
    kind: "chamado_novo",
    label: "Chamado novo",
    description: "Quando um cliente abre um chamado, ou alguém da equipe abre um interno.",
  },
  {
    kind: "cliente_respondeu",
    label: "Cliente respondeu",
    description: "Quando um cliente escreve num chamado que já existe.",
  },
  {
    kind: "alerta_novo",
    label: "Alerta de automação",
    description: "Quando uma automação registra um alerta, pelo painel ou pelo webhook.",
  },
] as const;

export const CLIENTE_KINDS = [
  {
    kind: "chamado_andamento",
    label: "Andamento dos chamados",
    description: "Quando respondemos ou mudamos o status de um chamado seu.",
  },
  {
    kind: "horas_acabando",
    label: "Aviso de horas",
    description: "Quando as horas do mês estão perto de acabar.",
  },
] as const;

export type EquipeKind = (typeof EQUIPE_KINDS)[number]["kind"];
export type ClienteKind = (typeof CLIENTE_KINDS)[number]["kind"];
export type NotificationKind = EquipeKind | ClienteKind;

/** Mapa kind -> ligado?. Ausência de chave significa LIGADO (o padrão). */
export type NotificationPrefs = Record<string, boolean>;

export function estaLigado(prefs: NotificationPrefs, kind: string): boolean {
  return prefs[kind] !== false;
}
