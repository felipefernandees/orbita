import type { Metadata, Viewport } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import "./globals.css";

/**
 * A fonte original deste projeto e a General Sans, da Fontshare. Ela NAO vem
 * junto no repositorio porque redistribuir arquivo de fonte exige respeitar a
 * licenca de quem a criou, e nao da pra presumir isso por conta.
 *
 * No lugar dela entra a Plus Jakarta Sans, que e bem proxima no desenho, tem
 * licenca aberta (SIL Open Font License) e instala sozinha pelo Google Fonts,
 * sem passo manual nenhum.
 *
 * Quer o visual identico ao original? Baixe a General Sans em
 * fontshare.com/fonts/general-sans, coloque o .woff2 em app/fonts/ e troque
 * este bloco por:
 *
 *   import localFont from "next/font/local";
 *   const fonteSans = localFont({
 *     src: "./fonts/GeneralSans-Variable.woff2",
 *     variable: "--font-sans",
 *     weight: "200 700",
 *     display: "swap",
 *   });
 */
const fonteSans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Órbita · Central de Operações",
  description: "Órbita: gestão de clientes, entregas, horas e credenciais.",
  applicationName: "Órbita",
  icons: {
    icon: [{ url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // Compatibilidade com iOS anterior ao respeito total do manifest padrao
  // (display: standalone): sem isso, versoes mais antigas do Safari podem
  // abrir dentro do proprio Safari (com a barra de endereco) em vez de
  // tela cheia mesmo depois de "Adicionar a Tela de Inicio".
  appleWebApp: {
    capable: true,
    title: "Órbita",
    // black-translucent é o ÚNICO valor que faz a webview ocupar a tela
    // inteira no iPhone, passando por baixo da barra de status. É o que
    // permite a cor do app chegar até o relógio: a Apple ignora theme-color
    // em app instalado e só respeita esta meta, que aceita três valores
    // fixos (default, black, black-translucent) e nenhum aceita cor livre.
    //
    // O preço: o texto do relógio e da bateria fica SEMPRE branco. Por isso
    // a faixa da área de segurança é pintada de escuro no RootLayout, em
    // todas as telas. Decisão de produto, vendo o trade-off: a cor sobe e o
    // topo vira escuro.
    statusBarStyle: "black-translucent",
  },
  other: {
    // O Next 16 não emite mais esta meta legada sozinho, e o
    // black-translucent depende dela pra valer no iOS. Sem ela, a webview
    // continua começando abaixo da barra de status.
    "apple-mobile-web-app-capable": "yes",
  },
};

// viewport-fit=cover: obrigatorio pro black-translucent e pros insets de
// safe-area valerem. Sem ele, conteudo colado embaixo (ex.: botoes fixos)
// some atras da barra de gestos do iPhone.
//
// themeColor NAO tem efeito no iPhone com o app instalado (a Apple ignora
// essa meta e so respeita apple-mobile-web-app-status-bar-style). Fica aqui
// porque o Android e o Chrome respeitam, e la ele pinta o chrome do
// navegador com o tema certo.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F4F0" },
    { media: "(prefers-color-scheme: dark)", color: "#1A1917" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${fonteSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          {/* Faixa da área de segurança (o topo onde ficam relógio e bateria).
              Com black-translucent a webview vai a tela cheia e o texto da
              barra de status é sempre BRANCO, então esta faixa precisa ser
              escura pra ele continuar legível.

              Três detalhes que a fazem estar certa:
              1. Vale no APP INTEIRO (está no RootLayout), não só quando o
                 menu abre. Pintar só no menu deixaria o relógio branco sobre
                 o creme em todas as outras telas, que é pior que o problema
                 original.
              2. A ALTURA nasce da própria medida do aparelho
                 (env(safe-area-inset-top)). Em tela sem notch, e no desktop,
                 isso é 0 e a faixa simplesmente não existe: nada de bloco
                 preto surgindo do nada.
              3. z-index acima do menu lateral (z-50) e sem capturar toque,
                 pra continuar escura com o menu aberto e não roubar clique
                 de nada que passe por baixo. */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 z-100 bg-[#1A1917]"
            style={{ height: "env(safe-area-inset-top)" }}
          />
          {children}
          <Toaster richColors position="bottom-right" />
          <ServiceWorkerRegister />
        </ThemeProvider>
      </body>
    </html>
  );
}
