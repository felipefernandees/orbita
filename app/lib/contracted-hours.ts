/**
 * Matemática de horas do cliente, compartilhada entre a tela interna de
 * chamados e o portal, pra os dois lugares mostrarem exatamente o mesmo
 * número (foi por isso que este arquivo nasceu, na rodada 9).
 *
 * Existem DOIS tipos de hora, e confundir os dois estraga o número que o
 * cliente lê:
 *
 *   MENSAL contratada (ops_client_financials.horas_contratadas_mes)
 *     Pacote fixo do mês, cadastrado no financeiro porque é dado de contrato.
 *     NÃO acumula: o que sobra não passa pro mês seguinte.
 *
 *   EXTRA avulsa (ops_client_hour_credits, lançada na tela de chamados)
 *     Hora "a mais", comprada fora do pacote ou dada de cortesia. NÃO expira,
 *     porque é compra pontual e evaporar seria tirar do cliente algo que ele
 *     pagou.
 *
 * Ordem de consumo: primeiro a mensal, depois a extra. Assim a hora que ia
 * evaporar de qualquer jeito é gasta antes da que não evapora.
 *
 * Quem calcula de verdade é o banco (ops_client_hours_summary), pra portal e
 * equipe lerem da mesma fonte. Este arquivo só lê o resultado e deriva o que
 * as telas mostram.
 */

/** Espelho do jsonb devolvido por ops_client_hours_summary. */
export type ClientHoursSummaryRow = {
  contratadas_mes: number | string | null;
  consumidas_mes_ms: number | string;
  extra_creditadas_ms: number | string;
  extra_consumidas_ms: number | string;
  extra_saldo_ms: number | string;
};

export type ClientHours = {
  /** Pacote mensal contratado, em horas. null = não tem contrato de horas. */
  contractedHours: number | null;
  consumedMs: number;
  /** Sobra do pacote DESTE mês (nunca negativa). */
  monthlyRemainingMs: number;
  /** Quanto passou do pacote do mês, se passou. */
  overMonthlyMs: number;
  extraCreditedMs: number;
  extraConsumedMs: number;
  /** Horas extras ainda disponíveis. Não expiram. */
  extraBalanceMs: number;
  /** Sobra do mês mais saldo extra: o que realmente ainda dá pra usar. */
  totalAvailableMs: number;
  /** true quando não há pacote nem extra: a tela inteira some. */
  empty: boolean;
  /** Passou do pacote E não tem extra pra cobrir. */
  overLimit: boolean;
};

function num(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function deriveClientHours(row: ClientHoursSummaryRow | null | undefined): ClientHours {
  const contractedRaw = row?.contratadas_mes;
  const contractedHours =
    contractedRaw === null || contractedRaw === undefined ? null : num(contractedRaw);

  const consumedMs = num(row?.consumidas_mes_ms);
  const contractedMs = (contractedHours ?? 0) * 3_600_000;

  const monthlyRemainingMs = Math.max(0, contractedMs - consumedMs);
  const overMonthlyMs = Math.max(0, consumedMs - contractedMs);

  const extraCreditedMs = num(row?.extra_creditadas_ms);
  const extraConsumedMs = num(row?.extra_consumidas_ms);
  const extraBalanceMs = num(row?.extra_saldo_ms);

  return {
    contractedHours,
    consumedMs,
    monthlyRemainingMs,
    overMonthlyMs,
    extraCreditedMs,
    extraConsumedMs,
    extraBalanceMs,
    totalAvailableMs: monthlyRemainingMs + extraBalanceMs,
    empty: contractedHours === null && extraCreditedMs === 0,
    // Estourou de verdade: passou do pacote e as extras não cobrem o excedente.
    overLimit: overMonthlyMs > 0 && extraBalanceMs === 0,
  };
}
