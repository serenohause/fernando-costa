import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { togglePrivacy } from '@/lib/privacy'
import { usePrivacy } from '@/lib/use-privacy'
import { cn } from '@/lib/utils'

/*
  O OLHO DA BARRA DO TOPO (prototypes/privacidade.html, seção 1): logo depois
  do sino, antes do "?". Desligado, é um ícone-botão igual aos vizinhos (ghost
  icon, h-9 w-9). Ligado, se preenche (--primary) e, de sm para cima, vira a
  pílula "[olho riscado] Dados ocultos" — o próprio botão é o lembrete. No
  celular fica só o ícone preenchido.

  ATALHO Ctrl+Shift+. (⌘⇧. no Mac), lido por `event.code === 'Period'`: no
  ABNT2, Shift+. vira ">" em `event.key`. Funciona até dentro de campo de
  texto — é atalho de emergência.

  Sem toast: a pílula é o retorno visual; o leitor de tela ouve pelo aria-live.
*/
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const KEYS = IS_MAC ? '⌘ ⇧ .' : 'Ctrl Shift .'

export default function PrivacyButton() {
  const on = usePrivacy()
  const [announce, setAnnounce] = useState('')
  const first = useRef(true)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'Period') {
        event.preventDefault()
        togglePrivacy()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setAnnounce(on ? 'Dados sensíveis ocultos' : 'Dados sensíveis visíveis')
  }, [on])

  const label = on ? 'Mostrar dados sensíveis' : 'Ocultar dados sensíveis'

  return (
    <>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant={on ? 'default' : 'ghost'}
              size="icon"
              aria-pressed={on}
              aria-label={label}
              aria-keyshortcuts="Control+Shift+Period"
              data-privacy-toggle=""
              onClick={togglePrivacy}
              className={cn(
                'select-none',
                on && 'shadow-none sm:w-auto sm:gap-1.5 sm:pl-2.5 sm:pr-3',
              )}
            >
              {on ? <EyeOff className="w-5 h-5 select-none" /> : <Eye className="w-5 h-5 select-none" />}
              {on ? <span className="max-sm:hidden text-xs font-medium">Dados ocultos</span> : null}
            </Button>
          </TooltipTrigger>
          <TooltipContent className="flex items-center gap-2">
            <span>{label}</span>
            <kbd className="whitespace-nowrap rounded-[4px] border border-b-2 border-primary-foreground/35 bg-transparent px-[0.3125rem] py-px font-mono text-[0.6875rem] font-medium leading-none text-inherit">
              {KEYS}
            </kbd>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </>
  )
}
