import { redirect, notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { getClientBySlug } from "@/lib/clients-meta";
import type { Credential } from "@/lib/vault/vault-meta";
import { CofreView } from "@/components/cofre/cofre-view";

/**
 * Cofre escopado a UM cliente (seletor de contexto, 2026-07-30). Diferente
 * da ficha (clientes/[slug], owner-only), esta rota é aberta a qualquer
 * usuário logado, mesma regra da visão geral /cofre: quem filtra de
 * verdade é a RLS de ops_credentials (owner vê tudo, colaborador só o que
 * tem grant), a coluna secret_ciphertext continua bloqueada por privilégio
 * de coluna independente de tudo isso.
 */
export default async function CofreDoClientePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  const client = await getClientBySlug(supabase, slug);
  if (!client) notFound();

  const isOwner = profile.role === "owner";

  const { data: credentials } = await supabase
    .from("ops_credentials")
    .select("id, client_id, tool_name, label, username, notes, created_by, created_at, updated_at")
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
      supabase.from("ops_credential_grants").select("credential_id, user_id").in("credential_id", credentialIds),
      supabase.from("ops_credential_portal_grants").select("credential_id").in("credential_id", credentialIds),
    ]);
    for (const g of grants ?? []) {
      const list = grantsByCredential.get(g.credential_id) ?? [];
      list.push(g.user_id);
      grantsByCredential.set(g.credential_id, list);
    }
    portalGrantedCredentialIds = new Set((portalGrants ?? []).map((g) => g.credential_id));
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Cofre · {client.name}</h1>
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
    </div>
  );
}
