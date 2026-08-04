"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = {
  error?: string;
};

export async function login(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Informe e-mail e senha." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "E-mail ou senha invalidos." };
  }

  redirect("/dashboard");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export type SignupState = {
  error?: string;
  success?: string;
};

/**
 * Primeiro acesso: cria a conta somente se o e-mail estiver liberado em
 * ops_invite_roles. A checagem usa a funcao SECURITY DEFINER
 * ops_email_invited(text), entao a tabela nunca e exposta ao anon.
 */
export async function signup(
  _prevState: SignupState,
  formData: FormData
): Promise<SignupState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Informe e-mail e senha." };
  }
  if (password.length < 8) {
    return { error: "A senha precisa ter pelo menos 8 caracteres." };
  }

  const supabase = await createClient();

  const { data: invited, error: inviteError } = await supabase.rpc(
    "ops_email_invited",
    { p_email: email }
  );

  if (inviteError) {
    return { error: "Não foi possível validar o convite. Tente de novo." };
  }
  if (!invited) {
    return { error: "Este e-mail não tem acesso liberado na Central de Operações." };
  }

  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    if (error.code === "user_already_exists") {
      return { error: "Este e-mail já tem conta criada. Use a aba Entrar." };
    }
    return { error: "Não foi possível criar a conta. Tente de novo." };
  }

  if (data.session) {
    redirect("/dashboard");
  }

  return {
    success:
      "Conta criada. Confirme o cadastro pelo link enviado ao seu e-mail e depois entre normalmente.",
  };
}
