import * as React from 'react'
import * as ProgressPrimitive from '@radix-ui/react-progress'

import { cn } from '@/lib/utils'

/* Porta de projeto-original/src/components/ui/progress.jsx, classe por classe.
   O `forwardRef` do original virou componente de função com `ref` em prop, como
   os demais componentes de ui/ deste projeto (React 19). */
/* `indicatorClassName` é adição: a barra de usuários da assinatura pinta o
   indicador de rosa quando o plano enche (prototypes/assinatura.html, tela 6). */
function Progress({
  className,
  indicatorClassName,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { indicatorClassName?: string }) {
  return (
    <ProgressPrimitive.Root
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-primary/20', className)}
      value={value}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={cn('h-full w-full flex-1 bg-primary transition-all', indicatorClassName)}
        style={{ transform: `translateX(-${100 - (value ?? 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
