"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import type { ClientFinancials } from "@/lib/clients-meta";
import { updateFinancialsAction, type ActionState } from "@/lib/actions/clients";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const initialState: ActionState = {};

function toInputValue(value: number | null): string {
  if (value === null || value === undefined) return "";
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Salvando..." : "Salvar financeiro"}
    </Button>
  );
}

export function ClientFinancialsForm({
  clientId,
  slug,
  financials,
}: {
  clientId: string;
  slug: string;
  financials: ClientFinancials;
}) {
  const [state, formAction] = useActionState(
    updateFinancialsAction,
    initialState
  );

  useEffect(() => {
    if (state.error) toast.error(state.error);
    if (state.success) toast.success(state.success);
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Financeiro</CardTitle>
        <CardDescription>
          Visível apenas para owners. Colaboradores nunca acessam estes valores.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="slug" value={slug} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="fin-valor" className="text-sm font-medium">
                Valor do contrato (R$)
              </label>
              <Input
                id="fin-valor"
                name="valor_contrato"
                inputMode="decimal"
                placeholder="0,00"
                defaultValue={toInputValue(financials.valor_contrato)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="fin-recorrencia" className="text-sm font-medium">
                Recorrência mensal (R$)
              </label>
              <Input
                id="fin-recorrencia"
                name="recorrencia_mensal"
                inputMode="decimal"
                placeholder="0,00"
                defaultValue={toInputValue(financials.recorrencia_mensal)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="fin-horas-contratadas" className="text-sm font-medium">
                Horas contratadas / mês
              </label>
              <Input
                id="fin-horas-contratadas"
                name="horas_contratadas_mes"
                inputMode="decimal"
                placeholder="Ex.: 20"
                defaultValue={toInputValue(financials.horas_contratadas_mes)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="fin-custo" className="text-sm font-medium">
                Custo mensal (R$)
              </label>
              <Input
                id="fin-custo"
                name="custo_mensal"
                inputMode="decimal"
                placeholder="0,00"
                defaultValue={toInputValue(financials.custo_mensal)}
              />
              <p className="text-xs text-muted-foreground">
                Ferramentas, infra, terceiros: o que sai pra atender este cliente.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="fin-notas" className="text-sm font-medium">
              Notas
            </label>
            <Textarea
              id="fin-notas"
              name="notas"
              rows={3}
              placeholder="Condições de pagamento, reajustes, observações..."
              defaultValue={financials.notas ?? ""}
            />
          </div>
          <div className="flex justify-end">
            <SaveButton />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
