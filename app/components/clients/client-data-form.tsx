"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { CLIENT_STATUSES, type Client } from "@/lib/clients-meta";
import { updateClientAction, type ActionState } from "@/lib/actions/clients";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const initialState: ActionState = {};

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Salvando..." : "Salvar dados"}
    </Button>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

export function ClientDataForm({
  client,
  canEdit,
}: {
  client: Client;
  canEdit: boolean;
}) {
  const [status, setStatus] = useState<string>(client.status);
  const [state, formAction] = useActionState(updateClientAction, initialState);

  useEffect(() => {
    if (state.error) toast.error(state.error);
    if (state.success) toast.success(state.success);
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dados do cliente</CardTitle>
        <CardDescription>
          {canEdit
            ? "Ficha cadastral e status do pipeline."
            : "Visualização somente leitura. Edição disponível apenas para owners."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="clientId" value={client.id} />
          <input type="hidden" name="slug" value={client.slug} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" htmlFor="f-name">
              <Input
                id="f-name"
                name="name"
                defaultValue={client.name}
                disabled={!canEdit}
                required
                minLength={2}
              />
            </Field>
            <Field label="Status">
              <input type="hidden" name="status" value={status} />
              <Select
                items={CLIENT_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
                value={status}
                onValueChange={(v) => setStatus(String(v))}
                disabled={!canEdit}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLIENT_STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="CNPJ" htmlFor="f-cnpj">
              <Input
                id="f-cnpj"
                name="cnpj"
                defaultValue={client.cnpj ?? ""}
                disabled={!canEdit}
                placeholder="00.000.000/0000-00"
              />
            </Field>
            <Field label="CPF" htmlFor="f-cpf">
              <Input
                id="f-cpf"
                name="cpf"
                defaultValue={client.cpf ?? ""}
                disabled={!canEdit}
                placeholder="000.000.000-00"
              />
            </Field>
            <Field label="E-mail" htmlFor="f-email">
              <Input
                id="f-email"
                name="email"
                type="email"
                defaultValue={client.email ?? ""}
                disabled={!canEdit}
              />
            </Field>
            <Field label="WhatsApp" htmlFor="f-whatsapp">
              <Input
                id="f-whatsapp"
                name="whatsapp"
                defaultValue={client.whatsapp ?? ""}
                disabled={!canEdit}
                placeholder="(00) 00000-0000"
              />
            </Field>
            <Field label="Sócio administrador" htmlFor="f-socio">
              <Input
                id="f-socio"
                name="socio_admin"
                defaultValue={client.socio_admin ?? ""}
                disabled={!canEdit}
              />
            </Field>
            <Field label="Produto" htmlFor="f-produto">
              <Input
                id="f-produto"
                name="produto"
                defaultValue={client.produto ?? ""}
                disabled={!canEdit}
                placeholder="Ex.: Agente de IA + CRM"
              />
            </Field>
            <Field label="Tempo de implementação" htmlFor="f-tempo">
              <Input
                id="f-tempo"
                name="tempo_implementacao"
                defaultValue={client.tempo_implementacao ?? ""}
                disabled={!canEdit}
                placeholder="Ex.: 30 dias"
              />
            </Field>
            <Field label="Data de início" htmlFor="f-start">
              <Input
                id="f-start"
                name="start_date"
                type="date"
                defaultValue={client.start_date ?? ""}
                disabled={!canEdit}
              />
            </Field>
          </div>
          <Field label="Endereço" htmlFor="f-endereco">
            <Textarea
              id="f-endereco"
              name="endereco"
              defaultValue={client.endereco ?? ""}
              disabled={!canEdit}
              rows={2}
            />
          </Field>
          {canEdit ? (
            <div className="flex justify-end">
              <SaveButton />
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
