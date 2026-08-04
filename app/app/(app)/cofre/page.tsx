import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import type { Credential, CredentialAccessLogRow } from "@/lib/vault/vault-meta";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CofreView } from "@/components/cofre/cofre-view";
import { AccessLogTable, type AccessLogRowView } from "@/components/cofre/access-log-table";

export default async function CofrePage() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  const isOwner = profile.role === "owner";

  // RLS ja filtra: owner ve tudo, colaborador so ve credenciais com grant.
  // A coluna secret_ciphertext nunca aparece aqui (privilegio de coluna).
  const [{ data: credentials }, { data: clients }] = await Promise.all([
    supabase
      .from("ops_credentials")
      .select(
        "id, client_id, tool_name, label, username, notes, created_by, created_at, updated_at"
      )
      .order("tool_name", { ascending: true })
      .returns<Credential[]>(),
    supabase.from("ops_clients").select("id, name, slug").order("name", { ascending: true }),
  ]);

  // Nomes de perfil para "criada por" (sempre) e para os avatares de acesso e
  // o log (so owner busca essas duas ultimas coisas). ops_profiles_select ja
  // restringe o que um colaborador consegue ver de outros perfis.
  const { data: allProfiles } = await supabase
    .from("ops_profiles")
    .select("user_id, name, email, role")
    .order("name", { ascending: true });
  const profileNameById = new Map((allProfiles ?? []).map((p) => [p.user_id, p.name]));

  const grantsByCredential = new Map<string, string[]>();
  let portalGrantedCredentialIds = new Set<string>();
  let accessLogRows: AccessLogRowView[] = [];

  if (isOwner) {
    const credentialIds = (credentials ?? []).map((c) => c.id);
    const [{ data: grants }, { data: portalGrants }, { data: logRows }] = await Promise.all([
      credentialIds.length
        ? supabase
            .from("ops_credential_grants")
            .select("credential_id, user_id")
            .in("credential_id", credentialIds)
        : Promise.resolve({ data: [] as { credential_id: string; user_id: string }[] }),
      credentialIds.length
        ? supabase
            .from("ops_credential_portal_grants")
            .select("credential_id")
            .in("credential_id", credentialIds)
        : Promise.resolve({ data: [] as { credential_id: string }[] }),
      supabase
        .from("ops_credential_access_log")
        .select("id, credential_id, user_id, action, at")
        .order("at", { ascending: false })
        .limit(300)
        .returns<CredentialAccessLogRow[]>(),
    ]);

    for (const g of grants ?? []) {
      const list = grantsByCredential.get(g.credential_id) ?? [];
      list.push(g.user_id);
      grantsByCredential.set(g.credential_id, list);
    }
    portalGrantedCredentialIds = new Set((portalGrants ?? []).map((g) => g.credential_id));

    const credentialLabelById = new Map(
      (credentials ?? []).map((c) => [c.id, c.label?.trim() || c.tool_name])
    );
    accessLogRows = (logRows ?? []).map((row) => ({
      ...row,
      credentialLabel: credentialLabelById.get(row.credential_id) ?? "Credencial removida",
      personName: profileNameById.get(row.user_id) ?? "Usuário removido",
    }));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Cofre</h1>
      </div>

      {isOwner ? (
        <Tabs defaultValue="credenciais">
          <TabsList>
            <TabsTrigger value="credenciais">Credenciais</TabsTrigger>
            <TabsTrigger value="log">Log de acessos</TabsTrigger>
          </TabsList>
          <TabsContent value="credenciais" className="pt-2">
            <CofreView
              credentials={credentials ?? []}
              clients={clients ?? []}
              profiles={allProfiles ?? []}
              grantsByCredential={grantsByCredential}
              portalGrantedCredentialIds={portalGrantedCredentialIds}
              profileNameById={profileNameById}
              isOwner={isOwner}
            />
          </TabsContent>
          <TabsContent value="log" className="pt-2">
            <AccessLogTable rows={accessLogRows} />
          </TabsContent>
        </Tabs>
      ) : (
        <CofreView
          credentials={credentials ?? []}
          clients={clients ?? []}
          profiles={allProfiles ?? []}
          grantsByCredential={grantsByCredential}
          portalGrantedCredentialIds={portalGrantedCredentialIds}
          profileNameById={profileNameById}
          isOwner={isOwner}
        />
      )}
    </div>
  );
}
