"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        // O desenho continua 32x20; o after invisível estica o alvo pra 44x44
        // no celular (mesma técnica que o Checkbox já usava) e some no
        // desktop, onde o mouse acerta 20px sem drama.
        "peer relative inline-flex h-5 w-8 shrink-0 items-center rounded-full border border-transparent bg-input shadow-xs transition-colors outline-none after:absolute after:-inset-x-3 after:-inset-y-4 sm:after:hidden focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-primary dark:bg-input/80 dark:data-checked:bg-primary",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-4 translate-x-0.5 rounded-full bg-background shadow-lg ring-0 transition-transform data-checked:translate-x-[13px]"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
