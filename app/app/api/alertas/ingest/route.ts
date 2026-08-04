import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { enviaPushEquipe } from "@/lib/push";

/**
 * Webhook de ingestão de Alertas (n8n ou qualquer automação externa).
 * POST { secret, client_id, title, description?, flow_name?, payload? }.
 *
 * Não exige sessão (rota publica): a autenticação é o segredo, validado
 * dentro da RPC ops_ingest_alert (SECURITY DEFINER) contra ops_app_config.
 * Por isso usamos aqui um client Supabase "cru" com a chave anon (sem
 * cookies/sessão), mesmo padrão de "sem service role key no app" do Cofre
 * (ops_reveal_ciphertext): o Node nunca decide sozinho se o segredo é
 * válido, só repassa pro banco e devolve o resultado.
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const {
    secret,
    client_id: clientId,
    title,
    description,
    flow_name: flowName,
    payload,
  } = body as Record<string, unknown>;

  if (typeof secret !== "string" || !secret) {
    return NextResponse.json({ error: "Campo 'secret' obrigatório." }, { status: 400 });
  }
  if (typeof title !== "string" || !title.trim()) {
    return NextResponse.json({ error: "Campo 'title' obrigatório." }, { status: 400 });
  }
  if (clientId !== undefined && clientId !== null && typeof clientId !== "string") {
    return NextResponse.json({ error: "Campo 'client_id' inválido." }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data, error } = await supabase.rpc("ops_ingest_alert", {
    p_secret: secret,
    p_client_id: (clientId as string | undefined) ?? null,
    p_title: title,
    p_description: typeof description === "string" ? description : null,
    p_flow_name: typeof flowName === "string" ? flowName : null,
    p_payload: payload ?? null,
  });

  if (error) {
    const unauthorized = /unauthorized/i.test(error.message);
    return NextResponse.json(
      { error: unauthorized ? "Segredo inválido." : "Erro ao registrar o alerta." },
      { status: unauthorized ? 401 : 400 }
    );
  }

  // Alerta veio de fora (n8n e afins): push pra equipe inteira, ninguém a
  // excluir. Falha de push nunca invalida a ingestão, que já está gravada.
  await enviaPushEquipe(
    {
      title: "Alerta novo",
      body: typeof flowName === "string" && flowName ? `${title} · ${flowName}` : title,
      url: "/alertas",
    },
    { kind: "alerta_novo" }
  );

  return NextResponse.json({ id: data }, { status: 200 });
}
