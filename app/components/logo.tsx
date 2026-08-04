import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * =====================================================================
 * PONTO DE TROCA DA LOGO (Órbita)
 * =====================================================================
 * Ícone aprovado em 2026-07-29 (planeta + anel + satélite âmbar), sem
 * wordmark. Dois arquivos em public/, um por tema: o app troca sozinho via
 * classe dark do next-themes (className dark:hidden / dark:block abaixo).
 * Pra voltar ao texto, é só devolver LOGO_PNG_SRC para null.
 *
 * Ícone é quadrado (1:1), diferente do wordmark 4:1 que essa constante foi
 * calibrada originalmente. Se um dia a logo virar wordmark de novo, ajuste
 * LOGO_PNG_RATIO de volta.
 */
const LOGO_PNG_SRC: string | null = "/orbita-lockup-v1.png";
const LOGO_PNG_SRC_DARK: string | null = "/orbita-lockup-v1-dark.png";

/**
 * Proporção largura/altura do PNG. O lockup é 1473x438, ou seja, 3.363.
 * Se trocar o arquivo, ajuste aqui: é o que faz o Next reservar o espaço certo
 * e escolher a resolução servida.
 */
const LOGO_PNG_RATIO = 1473 / 438;

/** Nome da marca. Fonte única: mude aqui e muda em todo lugar que usa <Logo />. */
export const BRAND_NAME = "ÓRBITA";

/**
 * Logomarca da Órbita.
 *
 * Sem PNG: wordmark em texto, com o "Ó" no âmbar da marca (--brand) e o resto
 * em currentColor, então herda a cor do tema (grafite no claro, off-white no
 * escuro) e funciona nos dois sem ajuste.
 *
 * Com PNG: renderiza a imagem com a mesma altura, mantendo o alinhamento.
 */
export function Logo({ className }: { className?: string }) {
  if (LOGO_PNG_SRC) {
    // O width/height daqui NÃO é o tamanho na tela (quem manda é o CSS
    // h-full w-auto): é o que o Next usa pra decidir a resolução do arquivo
    // servido. Declarando 28 (a altura do span), em tela retina ele entregava
    // um PNG de 32px esticado pra 88px físicos no login (h-11), e o ícone
    // saía borrado. 128 dá folga pro maior uso atual e pra telas 3x.
    const alturaBase = 128;
    const size = Math.round(alturaBase * LOGO_PNG_RATIO);
    // O alt das imagens fica vazio de propósito: são duas <img> (clara e
    // escura) para a MESMA marca, e quem nomeia pro leitor de tela é o
    // aria-label do span. Com alt nas duas, "Órbita" seria anunciado em
    // duplicata.
    return (
      <span
        aria-label={BRAND_NAME}
        role="img"
        className={cn(
          "inline-flex h-9 w-auto items-center select-none",
          className
        )}
      >
        <Image
          src={LOGO_PNG_SRC}
          alt=""
          width={size}
          height={alturaBase}
          priority
          className="block h-full w-auto dark:hidden"
        />
        {LOGO_PNG_SRC_DARK && (
          <Image
            src={LOGO_PNG_SRC_DARK}
            alt=""
            width={size}
            height={alturaBase}
            priority
            className="hidden h-full w-auto dark:block"
          />
        )}
      </span>
    );
  }

  return (
    <span
      aria-label={BRAND_NAME}
      role="img"
      className={cn(
        // Sem tamanho de fonte aqui de proposito: quem chama define (text-lg,
        // text-2xl...), do mesmo jeito que antes definia a altura do SVG.
        "font-heading inline-flex items-center leading-none font-semibold tracking-[0.18em] select-none",
        className
      )}
    >
      <span aria-hidden="true" className="text-brand">
        Ó
      </span>
      <span aria-hidden="true">RBITA</span>
    </span>
  );
}
