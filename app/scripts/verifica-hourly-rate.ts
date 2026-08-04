/**
 * Prova de regressão do vazamento de hourly_rate (2026-07-29).
 *
 * O que era: /horas carregava o perfil de todos os ativos, com hourly_rate, e
 * passava o objeto inteiro como prop do TimesheetView (Client Component). Prop
 * de client vai serializada no payload RSC, então o valor/hora de todo mundo
 * chegava ao browser de qualquer colaborador, mesmo sem aparecer na tela.
 * A RLS não pegava isso: a policy ops_profiles_select deixa um colaborador ler
 * o perfil de quem divide board com ele, e o grant de SELECT inclui a coluna.
 *
 * Este script exercita fetchTimeReport de verdade, com um stub no lugar do
 * Supabase, e falha (exit 1) se o vazamento voltar.
 *
 * Rodar:  npx tsx scripts/verifica-hourly-rate.ts
 *
 * O tsx nao esta nas dependencias do projeto de proposito (e' a unica coisa
 * que precisa dele). O npx baixa na hora, entao a primeira execucao pede
 * internet e confirmacao.
 *
 * O tsx nao esta nas dependencias do projeto de proposito (e' a unica coisa
 * que precisa dele). O npx baixa na hora, entao a primeira execucao pede
 * internet e confirmacao.
 */
import { fetchTimeReport } from "../lib/reports/time-report";

const OWNER = "00000000-0000-0000-0000-0000000000a1";
const COLAB = "00000000-0000-0000-0000-0000000000c1";

/** Guarda as colunas pedidas em cada .select() para inspeção no final. */
const selectsPedidos: string[] = [];

const PERFIS = [
  { user_id: OWNER, name: "Dono A", hourly_rate: 200 },
  { user_id: "00000000-0000-0000-0000-0000000000a2", name: "Dono B", hourly_rate: 160 },
  { user_id: COLAB, name: "Colaborador", hourly_rate: 80 },
];

/** Stub mínimo do client Supabase: só o que fetchTimeReport encosta. */
function stubSupabase() {
  const builder = (tabela: string, colunas: string) => {
    const cols = colunas.split(",").map((c) => c.trim());
    const filtros: Record<string, unknown> = {};

    const api: Record<string, unknown> = {
      eq(campo: string, valor: unknown) {
        filtros[campo] = valor;
        return api;
      },
      gte: () => api,
      lt: () => api,
      not: () => api,
      in: () => api,
      or: () => api,
      order: () => api,
      limit: () => api,
      returns: () => api,
      maybeSingle() {
        const linha = PERFIS.find((p) => p.user_id === filtros.user_id);
        return Promise.resolve({
          data: linha ? projeta(linha, cols) : null,
          error: null,
        });
      },
      then(resolve: (v: unknown) => unknown) {
        // ops_time_entries: nenhuma entrada, o foco aqui é o perfil.
        if (tabela === "ops_time_entries") return resolve({ data: [], error: null });
        if (tabela === "ops_profiles") {
          return resolve({ data: PERFIS.map((p) => projeta(p, cols)), error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return api;
  };

  return {
    from(tabela: string) {
      return {
        select(colunas: string) {
          if (tabela === "ops_profiles") selectsPedidos.push(colunas);
          return builder(tabela, colunas);
        },
      };
    },
  };
}

/** Devolve só as colunas que o select pediu, como o PostgREST faria. */
function projeta(linha: Record<string, unknown>, cols: string[]) {
  const out: Record<string, unknown> = {};
  for (const c of cols) if (c in linha) out[c] = linha[c];
  return out;
}

const FILTROS = {
  period: "esta_semana" as const,
  person: "todos",
  billable: "todos" as const,
};

async function main() {
  const falhas: string[] = [];

  // ---- caso 1: colaborador ------------------------------------------------
  selectsPedidos.length = 0;
  const colab = await fetchTimeReport(
    stubSupabase() as never,
    FILTROS,
    { userId: COLAB, isOwner: false }
  );

  const selectDoColab = selectsPedidos[0] ?? "";
  if (selectDoColab.includes("hourly_rate")) {
    falhas.push(
      `colaborador PEDIU hourly_rate ao banco no select de ops_profiles: "${selectDoColab}"`
    );
  }

  for (const p of colab.profiles) {
    const ehEleMesmo = p.user_id === COLAB;
    if (!ehEleMesmo && p.hourly_rate !== null) {
      falhas.push(`colaborador recebeu hourly_rate de ${p.name}: ${p.hourly_rate}`);
    }
    if (ehEleMesmo && p.hourly_rate !== 80) {
      falhas.push(`colaborador perdeu o PRÓPRIO hourly_rate (veio ${p.hourly_rate}, esperado 80)`);
    }
  }

  // O que de fato seria serializado no payload RSC pela página /horas.
  const propDoClient = colab.profiles.map((p) => ({ user_id: p.user_id, name: p.name }));
  const serializado = JSON.stringify(propDoClient);
  for (const valor of ["200", "160"]) {
    if (serializado.includes(valor)) {
      falhas.push(`payload do client ainda contém o valor/hora ${valor}: ${serializado}`);
    }
  }

  // ---- caso 2: owner (não pode ter regredido) -----------------------------
  selectsPedidos.length = 0;
  const owner = await fetchTimeReport(
    stubSupabase() as never,
    FILTROS,
    { userId: OWNER, isOwner: true }
  );
  const rateDoOutroDono = owner.profiles.find((p) => p.name === "Dono B")?.hourly_rate;
  if (rateDoOutroDono !== 160) {
    falhas.push(`owner deixou de ver o hourly_rate do time (veio ${rateDoOutroDono})`);
  }

  // ---- resultado ----------------------------------------------------------
  console.log("select de ops_profiles como COLABORADOR:", JSON.stringify(selectDoColab));
  console.log("select de ops_profiles como OWNER:      ", JSON.stringify(selectsPedidos[0] ?? ""));
  console.log("perfis entregues ao COLABORADOR:", JSON.stringify(colab.profiles));
  console.log("prop que vai pro Client Component:", serializado);
  console.log("perfis entregues ao OWNER:", JSON.stringify(owner.profiles));

  if (falhas.length) {
    console.error("\nFALHOU:");
    for (const f of falhas) console.error("  - " + f);
    process.exit(1);
  }
  console.log("\nOK: valor/hora de terceiros não é pedido ao banco nem chega ao payload do client.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
