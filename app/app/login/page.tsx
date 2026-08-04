import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoginForm } from "@/components/login-form";
import { SignupForm } from "@/components/signup-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;

  return (
    <div
      className="relative flex flex-1 items-center justify-center bg-background px-4 py-16"
      style={{ paddingTop: "calc(4rem + env(safe-area-inset-top))" }}
    >
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <Logo className="mb-2 h-14 text-3xl" />
          <CardTitle className="sr-only">Central de Operações · Órbita</CardTitle>
          <CardDescription>
            Entre com sua conta ou crie a senha no primeiro acesso.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {erro === "sem-acesso" ? (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Este e-mail não tem acesso liberado na Central de Operações.
            </p>
          ) : null}
          <Tabs defaultValue="entrar">
            <TabsList className="w-full">
              <TabsTrigger value="entrar">Entrar</TabsTrigger>
              <TabsTrigger value="primeiro-acesso">Primeiro acesso</TabsTrigger>
            </TabsList>
            <TabsContent value="entrar" className="pt-2">
              <LoginForm />
            </TabsContent>
            <TabsContent value="primeiro-acesso" className="pt-2">
              <SignupForm />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
