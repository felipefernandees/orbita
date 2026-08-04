import { createClient } from "@/lib/supabase/server";

export type SessionProfile = {
  user_id: string;
  name: string;
  email: string;
  role: "owner" | "collaborator";
};

/**
 * Resolve o usuario logado e seu perfil ops numa unica chamada.
 * Retorna profile null quando nao ha sessao, o email nao tem perfil, ou o
 * perfil foi desativado (remocao de membro, item 2 da rodada 9): active=false
 * ja existia na tabela mas nao era checado em lugar nenhum, entao "remover"
 * alguem nunca revogava acesso de verdade. Aqui e' o unico funil que toda
 * pagina/action passa, entao e' o unico lugar que precisa da trava.
 */
export async function getSessionProfile() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, user: null, profile: null as SessionProfile | null };
  }

  const { data: row } = await supabase
    .from("ops_profiles")
    .select("user_id, name, email, role, active")
    .eq("user_id", user.id)
    .maybeSingle<SessionProfile & { active: boolean }>();

  if (!row || !row.active) {
    if (row) await supabase.auth.signOut();
    return { supabase, user: null, profile: null as SessionProfile | null };
  }

  const { active: _active, ...profile } = row;
  return { supabase, user, profile };
}
