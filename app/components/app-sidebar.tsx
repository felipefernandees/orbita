"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  KanbanSquare,
  Clock,
  ShieldCheck,
  Settings,
  AlertTriangle,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { ClientSwitcher } from "@/components/client-switcher";
import { activeClientSlugFromPathname } from "@/lib/client-context";
import type { ClientLite } from "@/lib/clients-meta";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  ownerOnly: boolean;
  /**
   * Quando um cliente está selecionado, o item passa a apontar pra cá. Item
   * sem scopedHref não tem equivalente por cliente (Clientes, Alertas,
   * Admin: só fazem sentido na visão geral) e some do menu nesse caso.
   * Decisão de produto: sair do contexto tem que ser sempre uma ação
   * explícita (pelo seletor), nunca o usuário clicar em algo e ser jogado
   * fora sem entender por quê.
   */
  scopedHref?: (slug: string) => string;
  /**
   * A ficha do cliente (clientes/[slug]) é owner-only por decisão de longa
   * data (nunca expor financeiro/credenciais pro colaborador). "Dashboard"
   * escopado aponta pra ficha, então some pro colaborador quando um cliente
   * está selecionado, mesmo aparecendo normal na visão geral.
   */
  scopedOwnerOnly?: boolean;
};

// Ordem e gating por papel (reformulacao v2, 2026-07-08): collaborator so
// enxerga Dashboard, Entregas, Horas e Cofre. Clientes e Alertas sao
// owner-only (nunca valores/MRR/financeiro pro collaborator). Ver tambem o
// guard defense-in-depth em cada page owner-only (redirect no server).
//
// scopedHref (seletor de cliente, 2026-07-30): Clientes, Alertas e Admin não
// têm equivalente por cliente e somem quando um cliente está selecionado.
export const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    ownerOnly: false,
    scopedHref: (slug) => `/clientes/${slug}`,
    scopedOwnerOnly: true,
  },
  { href: "/clientes", label: "Clientes", icon: Users, ownerOnly: true },
  {
    href: "/entregas",
    label: "Entregas",
    icon: KanbanSquare,
    ownerOnly: false,
    scopedHref: (slug) => `/clientes/${slug}/entregas`,
  },
  {
    href: "/chamados",
    label: "Chamados",
    icon: LifeBuoy,
    ownerOnly: true,
    scopedHref: (slug) => `/clientes/${slug}/chamados`,
  },
  {
    href: "/horas",
    label: "Horas",
    icon: Clock,
    ownerOnly: false,
    scopedHref: (slug) => `/clientes/${slug}/horas`,
  },
  { href: "/alertas", label: "Alertas", icon: AlertTriangle, ownerOnly: true },
  {
    href: "/cofre",
    label: "Cofre",
    icon: ShieldCheck,
    ownerOnly: false,
    scopedHref: (slug) => `/clientes/${slug}/cofre`,
  },
  { href: "/admin", label: "Admin", icon: Settings, ownerOnly: true },
];

/**
 * Qual item está ativo, dado o pathname. Não é um startsWith simples porque
 * o Dashboard escopado (/clientes/[slug]) é PREFIXO de Entregas/Chamados/
 * Horas/Cofre escopados (/clientes/[slug]/entregas etc.), sem isso os dois
 * ficariam marcados como ativos ao mesmo tempo. O prefixo mais específico
 * (mais longo) sempre vence.
 */
export function activeNavHref(pathname: string, resolvedHrefs: string[]): string | null {
  let best: string | null = null;
  for (const href of resolvedHrefs) {
    const matches = pathname === href || pathname.startsWith(`${href}/`);
    if (!matches) continue;
    if (!best || href.length > best.length) best = href;
  }
  return best;
}

/**
 * Filtra e resolve os itens de menu pro contexto atual (geral ou de um
 * cliente). Reusada pela sidebar de desktop e pelo drawer mobile, pra nunca
 * as duas divergirem.
 */
export function resolveNavItems({
  isOwner,
  activeClientSlug,
}: {
  isOwner: boolean;
  activeClientSlug: string | null;
}): Array<NavItem & { resolvedHref: string }> {
  return NAV_ITEMS.filter((item) => !item.ownerOnly || isOwner)
    .filter((item) => {
      if (!activeClientSlug) return true;
      if (!item.scopedHref) return false;
      if (item.scopedOwnerOnly && !isOwner) return false;
      return true;
    })
    .map((item) => ({
      ...item,
      resolvedHref:
        activeClientSlug && item.scopedHref ? item.scopedHref(activeClientSlug) : item.href,
    }));
}

export function AppSidebar({
  isOwner,
  clients,
}: {
  isOwner: boolean;
  clients: ClientLite[];
}) {
  const pathname = usePathname();
  const activeClientSlug = activeClientSlugFromPathname(pathname);
  const items = resolveNavItems({ isOwner, activeClientSlug });
  const currentActiveHref = activeNavHref(
    pathname,
    items.map((i) => i.resolvedHref)
  );

  return (
    <aside className="hidden w-64 shrink-0 flex-col bg-sidebar px-3 py-5 md:flex">
      <div className="mb-4 px-3">
        <Logo className="h-10 text-xl text-sidebar-foreground" />
      </div>
      <div className="mb-4">
        <ClientSwitcher clients={clients} activeSlug={activeClientSlug} isOwner={isOwner} />
      </div>
      <nav className="flex flex-1 flex-col gap-1">
        {items.map(({ resolvedHref, label, icon: Icon }) => {
          const active = resolvedHref === currentActiveHref;
          return (
            <Link
              key={resolvedHref}
              href={resolvedHref}
              className={cn(
                "flex items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
