/**
 * Tipos do Portal do cliente: token de acesso gerenciado na aba "Portal" da
 * ficha do cliente (owner-only) e consumido pela página pública /portal/[token].
 *
 * Nota (2026-07-29): a página do portal passou a ser a tela de Chamados e
 * consome a RPC ops_portal_tickets, cujos tipos vivem em portal-tickets-meta.ts.
 * A RPC ops_portal_data (progresso + checklists + tarefas visíveis) continua
 * existindo no banco e não foi removida, mas nenhuma tela usa ela hoje. Os
 * tipos dela saíram daqui para não dar a entender que ainda alimentam a tela.
 */

export type PortalToken = {
  id: string;
  client_id: string;
  token: string;
  enabled: boolean;
  created_at: string;
  last_seen_at: string | null;
};
