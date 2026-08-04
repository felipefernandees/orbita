"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Tabs } from "@/components/ui/tabs";

const GoToTabContext = createContext<(value: string) => void>(() => {});

/**
 * Usado por cartões dentro de uma aba pra pular pra outra (ex.: "cadastre em
 * Financeiro" saindo direto da Visão geral, item 6 da rodada 9). Só funciona
 * dentro de ClientFichaTabs.
 */
export function useGoToTab() {
  return useContext(GoToTabContext);
}

/**
 * Mesma API visual do Tabs de sempre (TabsList/TabsTrigger/TabsContent como
 * children, sem mudar nenhum deles), só que o valor ativo vira estado
 * controlado aqui em cima, pra qualquer cartão nested conseguir pedir pra
 * trocar de aba via useGoToTab() em vez de precisar de link externo/reload.
 */
export function ClientFichaTabs({
  children,
  defaultValue,
}: {
  children: ReactNode;
  defaultValue: string;
}) {
  const [value, setValue] = useState(defaultValue);

  return (
    <GoToTabContext.Provider value={setValue}>
      <Tabs value={value} onValueChange={(v) => setValue(String(v))}>
        {children}
      </Tabs>
    </GoToTabContext.Provider>
  );
}
