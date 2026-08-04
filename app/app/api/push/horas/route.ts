import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { enviaPushCliente } from "@/lib/push";

/**
 * Aviso pro CLIENTE de que as horas contratadas do mês estão acabando.
 *
 * É o único aviso que não nasce de uma ação de alguém, então é o único que
 * precisa de cron. Roda uma vez por dia, e não pode rodar mais que isso: o
 * plano da Vercel deste time é o Hobby, que limita cron a uma execução diária
 * e ainda assim com precisão de hora (a chamada marcada pras 12h UTC cai em
 * qualquer minuto entre 12:00 e 12:59). Expressão mais frequente que diária
 * FALHA no deploy, não é escolha de estilo. Ver vercel.json.
 *
 * Duas faixas, uma notificação cada, por cliente e por mês:
 *   80  → passou de 80% das horas contratadas
 *   100 → usou tudo que estava contratado
 * A idempotência mora no banco (ops_push_hours_notices, unique por
 * cliente + mês + faixa), então rodar duas vezes no mesmo dia não reenvia.
 *
 * Tom: quem lê isto é o cliente, não a equipe. Informativo, adulto,
 * nunca cobrança.
 */

export const dynamic = "force-dynamic";

type Pendente = {
  client_id: string;
  client_name: string;
  year_month: string;
  threshold: "80" | "100";
  contracted_hours: number;
  consumed_ms: number;
  portal_token: string | null;
};

function autorizado(request: NextRequest) {
  const esperado = process.env.CRON_SECRET;
  if (!esperado) return false;
  // A Vercel manda o CRON_SECRET neste header quando a env existe no projeto.
  return request.headers.get("authorization") === `Bearer ${esperado}`;
}

function textoDoAviso(p: Pendente) {
  const usadas = p.consumed_ms / 3_600_000;
  const restantes = Math.max(0, p.contracted_hours - usadas);

  if (p.threshold === "100") {
    return {
      title: "Horas do mês",
      body: `As ${p.contracted_hours}h contratadas deste mês já foram usadas. Se precisar de algo, é só abrir um chamado por aqui.`,
    };
  }
  return {
    title: "Horas do mês",
    body: `Você já usou ${usadas.toFixed(1)}h das ${p.contracted_hours}h deste mês. Restam cerca de ${restantes.toFixed(1)}h.`,
  };
}

export async function GET(request: NextRequest) {
  if (!autorizado(request)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }

  const segredo = process.env.PUSH_DISPATCH_SECRET;
  if (!segredo) {
    return NextResponse.json({ error: "PUSH_DISPATCH_SECRET ausente" }, { status: 500 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data, error } = await supabase.rpc("ops_push_hours_pending", {
    p_secret: segredo,
  });

  if (error) {
    console.error("[push/horas] falha ao listar pendentes:", error.message);
    return NextResponse.json({ error: "erro ao consultar" }, { status: 500 });
  }

  const pendentes = (data ?? []) as Pendente[];
  let enviados = 0;

  for (const p of pendentes) {
    const { title, body } = textoDoAviso(p);
    await enviaPushCliente(
      p.client_id,
      {
        title,
        body,
        url: p.portal_token ? `/portal/${p.portal_token}` : "/",
        tag: `horas-${p.year_month}`,
      },
      "horas_acabando"
    );

    // Carimba mesmo se nenhum dispositivo respondeu: o envio é "melhor
    // esforço" e reenviar todo dia seria pior que perder um aviso.
    const { error: marcaErro } = await supabase.rpc("ops_push_hours_mark", {
      p_secret: segredo,
      p_client_id: p.client_id,
      p_year_month: p.year_month,
      p_threshold: p.threshold,
    });
    if (marcaErro) console.error("[push/horas] falha ao marcar:", marcaErro.message);
    enviados += 1;
  }

  return NextResponse.json({ pendentes: pendentes.length, enviados }, { status: 200 });
}
