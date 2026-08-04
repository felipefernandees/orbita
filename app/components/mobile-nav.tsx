"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Menu, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { activeNavHref, resolveNavItems } from "@/components/app-sidebar";
import { ClientSwitcher } from "@/components/client-switcher";
import { activeClientSlugFromPathname } from "@/lib/client-context";
import type { ClientLite } from "@/lib/clients-meta";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";

/**
 * Nav mobile: a sidebar (components/app-sidebar.tsx) fica escondida abaixo de
 * md, entao esse botao de menu abre um drawer lateral com os mesmos links e
 * o mesmo seletor de cliente. Usa o Dialog do Base UI direto (nao o wrapper
 * components/ui/dialog.tsx, que e centralizado) para posicionar como painel
 * fixo a esquerda.
 */

/**
 * Enquanto o menu está aberto, o theme-color passa a valer a cor da sidebar.
 *
 * ATENÇÃO, o comentário anterior aqui estava ERRADO e dizia que isto resolvia
 * o iPhone. NÃO resolve: a Apple IGNORA theme-color em app instalado. Lá quem
 * manda é apple-mobile-web-app-status-bar-style, que aceita três valores
 * fixos (default, black, black-translucent) e nenhum deles recebe cor livre.
 * Quem faz a cor subir até o relógio no iPhone é o black-translucent mais a
 * faixa escura da área de segurança, as duas coisas no RootLayout.
 *
 * Isto fica porque no ANDROID e no Chrome a meta é respeitada, e ali pintar a
 * barra do sistema com a cor do menu é o comportamento certo. Em iOS é
 * inofensivo: a meta é simplesmente ignorada.
 */
function useThemeColorDoMenu(aberto: boolean) {
  useEffect(() => {
    if (!aberto) return;

    const metas = Array.from(
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    );
    if (metas.length === 0) return;

    const corDaSidebar = getComputedStyle(document.documentElement)
      .getPropertyValue("--sidebar")
      .trim();
    if (!corDaSidebar) return;

    const originais = metas.map((m) => m.content);
    metas.forEach((m) => {
      m.content = corDaSidebar;
    });

    // Restaura ao fechar E ao desmontar: sair da tela com o menu aberto não
    // pode deixar a faixa presa na cor do menu.
    return () => {
      metas.forEach((m, i) => {
        m.content = originais[i];
      });
    };
  }, [aberto]);
}
export function MobileNav({
  isOwner,
  clients,
}: {
  isOwner: boolean;
  clients: ClientLite[];
}) {
  const [open, setOpen] = useState(false);
  useThemeColorDoMenu(open);
  const pathname = usePathname();
  const activeClientSlug = activeClientSlugFromPathname(pathname);
  const items = resolveNavItems({ isOwner, activeClientSlug });
  const currentActiveHref = activeNavHref(
    pathname,
    items.map((i) => i.resolvedHref)
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger
        render={
          <Button variant="ghost" size="icon-sm" className="md:hidden">
            <Menu />
            <span className="sr-only">Abrir menu</span>
          </Button>
        }
      />
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        {/* O painel ocupa a tela inteira (inset-y-0) e o CONTEÚDO é que ganha
            o respiro da área de segurança, somado ao padding normal. Em tela
            sem notch env() vale 0, então continua exatamente o p-3 de antes:
            nenhum vão vazio. A logo não sai do lugar em aparelho nenhum. */}
        <DialogPrimitive.Popup
          style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}
          className="fixed inset-y-0 left-0 z-50 flex h-full w-64 flex-col bg-sidebar px-3 pb-3 outline-none duration-150 data-open:animate-in data-open:slide-in-from-left data-closed:animate-out data-closed:slide-out-to-left"
        >
          <div className="mb-4 flex items-center justify-between px-3">
            <Logo className="h-9 text-lg text-sidebar-foreground" />
            <DialogPrimitive.Close
              render={<Button variant="ghost" size="icon-sm" />}
            >
              <XIcon />
              <span className="sr-only">Fechar</span>
            </DialogPrimitive.Close>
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
                  onClick={() => setOpen(false)}
                  className={cn(
                    // min-h-11: este menu só existe no celular, então o alvo de
                    // 44px vale sempre aqui, sem breakpoint.
                    "flex min-h-11 items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition-colors",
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
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
