"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Building2, Check, ChevronsUpDown, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClientLite } from "@/lib/clients-meta";

/**
 * Seletor de cliente no topo da sidebar, estilo GoHighLevel: fechado mostra
 * o contexto ativo em duas linhas com seta de troca, aberto mostra busca mais
 * a lista com o endereço embaixo do nome.
 *
 * O contexto vive NA URL, nunca em cookie/estado local, decisão fechada de
 * projeto (refresh não pode perder o lugar, e o link tem que ser
 * compartilhável com o resto do time). Por isso este componente não guarda o cliente
 * ativo em estado: ele só LÊ `activeSlug` (calculado do pathname por quem
 * chama, ver lib/client-context.ts) e navega trocando a URL.
 *
 * Owner só entra na ficha do cliente (clientes/[slug] é owner-only), então
 * pro colaborador o clique num cliente cai direto em /entregas escopado, que
 * é o primeiro item que ele de fato acessa no menu de cliente.
 */
export function ClientSwitcher({
  clients,
  activeSlug,
  isOwner,
}: {
  clients: ClientLite[];
  activeSlug: string | null;
  isOwner: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const router = useRouter();

  const active = activeSlug ? (clients.find((c) => c.slug === activeSlug) ?? null) : null;

  const filtrados = useMemo(() => {
    const termo = search.trim().toLowerCase();
    if (!termo) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(termo) ||
        (c.endereco ?? "").toLowerCase().includes(termo)
    );
  }, [clients, search]);

  function selecionar(client: ClientLite | null) {
    setOpen(false);
    setSearch("");
    if (!client) {
      router.push("/dashboard");
      return;
    }
    router.push(isOwner ? `/clientes/${client.slug}` : `/clientes/${client.slug}/entregas`);
  }

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverPrimitive.Trigger
        render={
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-xl border border-transparent px-2.5 py-2 text-left transition-colors hover:border-border hover:bg-sidebar-accent/60"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
              {active ? <Building2 className="size-4" /> : <LayoutGrid className="size-4" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-sm font-medium text-sidebar-foreground">
                {active ? active.name : "Visão geral"}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {active ? (active.endereco || "Sem endereço cadastrado") : "Todos os clientes"}
              </span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        }
      />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          className="isolate z-50 outline-none"
          align="start"
          side="bottom"
          sideOffset={6}
        >
          <PopoverPrimitive.Popup className="z-50 w-72 rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-md outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente..."
              autoFocus
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/50"
            />
            <div className="mt-2 flex max-h-72 flex-col gap-0.5 overflow-y-auto">
              <button
                type="button"
                onClick={() => selecionar(null)}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent",
                  !active && "bg-accent/60"
                )}
              >
                <LayoutGrid className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 font-medium">Visão geral</span>
                {!active ? <Check className="size-4 shrink-0 text-primary" /> : null}
              </button>

              {filtrados.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                  Nenhum cliente encontrado.
                </p>
              ) : (
                filtrados.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => selecionar(c)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-accent",
                      active?.id === c.id && "bg-accent/60"
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{c.name}</span>
                      {c.endereco ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {c.endereco}
                        </span>
                      ) : null}
                    </div>
                    {active?.id === c.id ? (
                      <Check className="size-4 shrink-0 text-primary" />
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
