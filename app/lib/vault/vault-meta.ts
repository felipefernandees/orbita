/**
 * Metadados compartilhados do Cofre de credenciais: tipos e labels usados em
 * paginas e componentes. O tipo Credential nunca inclui secret_ciphertext:
 * a coluna e bloqueada por privilegio de coluna do Postgres (ops_0011) e so
 * acessivel via a funcao SECURITY DEFINER ops_reveal_ciphertext (ops_0012),
 * chamada em lib/actions/credentials.ts.
 */

export type Credential = {
  id: string;
  client_id: string | null;
  tool_name: string;
  label: string | null;
  username: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CredentialGrant = {
  credential_id: string;
  user_id: string;
};

export type CredentialAccessAction = "view" | "copy";

export type CredentialAccessLogRow = {
  id: string;
  credential_id: string;
  user_id: string;
  action: CredentialAccessAction;
  at: string;
};

export type CredentialClientLite = {
  id: string;
  name: string;
  slug: string;
};

// Reexportado por conveniencia: mesmo shape de ProfileLite (boards-meta.ts),
// evitando duplicar o tipo de perfil "leve" usado nos seletores de membros.
export type { ProfileLite as CredentialProfileLite } from "@/lib/boards-meta";

export const CREDENTIAL_ACCESS_LABELS: Record<CredentialAccessAction, string> = {
  view: "Revelou",
  copy: "Copiou",
};

/** Quanto tempo o segredo revelado fica visivel na UI antes de ser escondido de novo. */
export const REVEAL_VISIBLE_MS = 30_000;

export function credentialDisplayLabel(credential: Credential): string {
  return credential.label?.trim() || credential.tool_name;
}
