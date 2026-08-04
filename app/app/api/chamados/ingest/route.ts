import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { enviaPushEquipe } from "@/lib/push";

/**
 * Abertura de chamado por automação (n8n).
 *
 * O fluxo de erro do n8n manda um POST aqui e isso vira chamado do cliente,
 * com push pra equipe. Mesma filosofia do /api/alertas/ingest: rota pública,
 * autenticada por SEGREDO, e quem valida o segredo é o banco (dentro da RPC
 * ops_ingest_ticket, SECURITY DEFINER), nunca este arquivo. Sem service role
 * key, como em todo o resto do app.
 *
 * O segredo vai no CABEÇALHO (Authorization: Bearer, ou x-ops-secret), e é o
 * MESMO alert_ingest_secret que o webhook de alertas já usa: uma chave só
 * pra automação.
 *
 * O QUE O CLIENTE LÊ: `titulo` e `descricao`. Escreva esses dois em português
 * de gente. `workflow`, `execucao_url` e `tecnico` ficam só com a equipe (vão
 * pro payload/flow_name, que a RPC do portal não devolve), porque rastro de
 * pilha assusta quem não é técnico e não ajuda em nada quem só quer saber que
 * já estamos olhando.
 */

export const dynamic = "force-dynamic";

/** Rastro de pilha do Node é enorme, e ninguém precisa mandar megabytes. */
const LIMITE_CORPO_BYTES = 64 * 1024;

function segredoDoCabecalho(request: NextRequest): string | null {
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const direto = request.headers.get("x-ops-secret");
  return direto?.trim() || null;
}

export async function POST(request: NextRequest) {
  const segredo = segredoDoCabecalho(request);
  if (!segredo) {
    return NextResponse.json(
      { error: "Faltou o segredo no cabeçalho (Authorization: Bearer, ou x-ops-secret)." },
      { status: 401 }
    );
  }

  const tamanho = Number(request.headers.get("content-length") ?? 0);
  if (tamanho > LIMITE_CORPO_BYTES) {
    return NextResponse.json(
      { error: "Corpo grande demais. Corte o rastro de pilha antes de enviar." },
      { status: 413 }
    );
  }

  const bruto = await request.text();
  if (bruto.length > LIMITE_CORPO_BYTES) {
    return NextResponse.json({ error: "Corpo grande demais." }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(bruto);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("nao e objeto");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

  // Nomes de campo em português, que é a língua de quem monta o fluxo. Aceito
  // "cliente" e "client" pra não travar num detalhe de digitação.
  const cliente = texto(body.cliente) ?? texto(body.client) ?? texto(body.slug);
  const titulo = texto(body.titulo) ?? texto(body.title);
  const descricao = texto(body.descricao) ?? texto(body.description);
  const workflow = texto(body.workflow) ?? texto(body.fluxo);
  const execucaoUrl = texto(body.execucao_url) ?? texto(body.execution_url) ?? texto(body.url);
  const tecnico = texto(body.tecnico) ?? texto(body.technical) ?? texto(body.erro);

  if (!cliente) {
    return NextResponse.json(
      { error: "Campo 'cliente' obrigatório (use o slug, ex.: acme-ltda)." },
      { status: 400 }
    );
  }
  if (!titulo) {
    return NextResponse.json({ error: "Campo 'titulo' obrigatório." }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data, error } = await supabase.rpc("ops_ingest_ticket", {
    p_secret: segredo,
    p_client_slug: cliente,
    p_title: titulo,
    p_description: descricao,
    p_workflow: workflow,
    p_execution_url: execucaoUrl,
    p_technical: tecnico,
  });

  if (error) {
    if (/unauthorized/i.test(error.message)) {
      return NextResponse.json({ error: "Segredo inválido." }, { status: 401 });
    }
    // Cliente errado falha explicando, e dizendo o que veio: erro mudo aqui
    // vira chamado no cliente errado ou nenhum chamado, e ninguém percebe.
    const naoEncontrado = error.message.match(/cliente_nao_encontrado:(.*)/);
    if (naoEncontrado) {
      return NextResponse.json(
        {
          error: `Cliente não encontrado: "${naoEncontrado[1].trim()}". Use o slug exato do cliente (o mesmo que aparece na URL do portal).`,
          recebido: cliente,
        },
        { status: 404 }
      );
    }
    if (/titulo_obrigatorio/.test(error.message)) {
      return NextResponse.json({ error: "Campo 'titulo' obrigatório." }, { status: 400 });
    }
    console.error("[chamados/ingest] erro:", error.message);
    return NextResponse.json({ error: "Erro ao abrir o chamado." }, { status: 400 });
  }

  const resultado = data as {
    id: string;
    duplicado: boolean;
    ocorrencias: number;
    cliente: string;
  };

  // Push só na PRIMEIRA vez. Repetição do mesmo erro atualiza o contador do
  // chamado e fica quieta: é exatamente pra isso que a dedupe existe.
  if (!resultado.duplicado) {
    await enviaPushEquipe(
      {
        title: `Erro em automação · ${resultado.cliente}`,
        body: titulo,
        url: "/chamados",
        tag: `ticket-${resultado.id}`,
      },
      { kind: "chamado_novo" }
    );
  }

  return NextResponse.json(resultado, { status: 200 });
}
