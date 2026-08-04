import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/profile";
import { fetchTimeReport, type ReportFilters } from "@/lib/reports/time-report";
import { formatBRL, formatDate } from "@/lib/format";
import { brTime, msToDecimalHours, type BillableFilter, type PeriodPreset } from "@/lib/time-meta";

/**
 * Export CSV do relatorio de horas (fechamento de pagamento). Qualquer usuario
 * logado pode exportar, mas quem nao e owner so exporta as PROPRIAS horas
 * (forcado aqui de novo, nao so na UI, porque a rota e acessivel por URL direta).
 * Delimitador ";" e BOM UTF-8: convencao Excel pt-BR (evita ambiguidade com
 * a virgula decimal usada nos valores em R$/horas).
 */
export async function GET(request: NextRequest) {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) {
    return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const filters: ReportFilters = {
    period: (params.get("period") as PeriodPreset) || "esta_semana",
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    person: profile.role === "owner" ? (params.get("person") ?? "todos") : user.id,
    billable: (params.get("billable") as BillableFilter) || "todos",
    // Escopo de cliente (seletor de contexto): igual a period/from/to/person,
    // vem só da URL. Não há checagem extra de permissão aqui além da RLS
    // normal de ops_time_entries/ops_boards/ops_tickets, porque o filtro só
    // RESTRINGE o que já apareceria (allowlist), nunca amplia acesso.
    clientId: params.get("clientId") ?? undefined,
  };

  const { range, rows, profiles } = await fetchTimeReport(supabase, filters, {
    userId: user.id,
    isOwner: profile.role === "owner",
  });
  const rateByUser = new Map(profiles.map((p) => [p.user_id, p.hourly_rate]));

  function escape(value: string): string {
    if (/[;"\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  const header = [
    "pessoa",
    "data",
    "tarefa",
    "board",
    "descrição",
    "início",
    "fim",
    "duração (horas decimais)",
    "billable",
    "valor",
  ];

  const lines = [header.join(";")];

  for (const row of rows) {
    const decimalHours = msToDecimalHours(row.entry.duration_ms);
    const rate = rateByUser.get(row.entry.user_id);
    const valor = rate ? decimalHours * rate : 0;
    lines.push(
      [
        escape(row.userName),
        escape(formatDate(row.entry.started_at)),
        escape(row.taskTitle ?? ""),
        escape(row.boardName ?? ""),
        escape(row.entry.description ?? ""),
        escape(brTime(row.entry.started_at)),
        escape(brTime(row.entry.ended_at)),
        decimalHours.toFixed(2).replace(".", ","),
        row.entry.billable ? "sim" : "não",
        escape(formatBRL(valor)),
      ].join(";")
    );
  }

  const csv = "﻿" + lines.join("\r\n");
  const filename = `horas_${range.start}_a_${range.end}.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
