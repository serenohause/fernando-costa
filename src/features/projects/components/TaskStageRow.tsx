import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, Info, LoaderCircle, Lock } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { PhaseKey } from '@/lib/enums'
import type { StageOption } from '../flow'

/*
  A LINHA "ETAPA" DA LATERAL DO CARTÃO ABERTO (prototypes/fluxo-etapa.html).

  Mesmo desenho da DetailRow (TaskCard.tsx) — rótulo em cima, valor embaixo, o
  valor é o gatilho de um Popover w-64 com o título centralizado —, com o que só
  esta linha tem: o ponto da cor da coluna, o "parou em" da tarefa concluída, o
  "fora do quadro", a roda de salvando e, na lista, a LINHA DA TRAVA, entre a
  última etapa alcançável e a primeira trancada.

  QUEM DECIDE NÃO É ESTE ARQUIVO: cada opção chega com o desfecho de
  `moveTaskToPhase` (`stageOptionsFor`, flow.ts) — o mesmo que o arraste usa.
  Aqui só se desenha e se devolve a escolha.

  Etapa trancada continua focável (`aria-disabled`, não `disabled`): é por ela
  que a pessoa chega ao aviso com o que falta.
*/

const pickerItem =
  'w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-sm hover:bg-elevated focus-visible:bg-elevated dark:hover:bg-muted dark:focus-visible:bg-muted focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring'

export type StageRowValue = {
  label: string
  swatchClass: string
  /* "parou em X" (concluída) ou "fora do quadro" (etapa oculta). */
  sub: string | null
}

export default function TaskStageRow({
  value,
  options,
  swatchOf,
  canEdit,
  saving,
  flash,
  tagLabel,
  phaseLabel,
  onChoose,
}: {
  value: StageRowValue
  options: StageOption[]
  swatchOf: (color: string) => string
  canEdit: boolean
  saving: boolean
  flash: boolean
  /* O status operacional marcado — mudar de etapa o tira, e a lista avisa. */
  tagLabel: string | null
  phaseLabel: (phase: PhaseKey | null) => string
  onChoose: (option: StageOption) => void
}) {
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)

  const conteudo = (
    <>
      <span className="block text-xs text-muted-foreground mb-1">Etapa</span>
      <span className="flex min-w-0 min-h-6 items-center gap-2 text-sm text-foreground">
        <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full shrink-0 ${value.swatchClass}`} />
        <span className="min-w-0 truncate">{value.label}</span>
        {saving && (
          <>
            <LoaderCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-muted-foreground animate-spin" />
            <span className="sr-only">Salvando</span>
          </>
        )}
      </span>
      {value.sub && (
        <span className="block mt-0.5 pl-[1.125rem] text-xs leading-[1.35] text-muted-foreground">{value.sub}</span>
      )}
    </>
  )

  if (!canEdit || options.length === 0) {
    return <div className="px-2 py-1 -mx-2">{conteudo}</div>
  }

  const picks = () => Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const lista = picks()
    const i = lista.indexOf(document.activeElement as HTMLButtonElement)
    const ir = (j: number) => {
      event.preventDefault()
      lista[j]?.focus()
    }
    if (event.key === 'ArrowDown') ir(Math.min(lista.length - 1, i + 1))
    else if (event.key === 'ArrowUp') ir(Math.max(0, i - 1))
    else if (event.key === 'Home') ir(0)
    else if (event.key === 'End') ir(lista.length - 1)
    else if (event.key === 'Tab') event.preventDefault()
  }

  /* A primeira trancada recebe, logo acima dela, a linha da trava. */
  const primeiraTrancada = options.find((option) => option.outcome?.kind === 'blocked')
  const trava = primeiraTrancada?.outcome?.kind === 'blocked' ? primeiraTrancada.outcome : null

  return (
    <Popover open={open && !saving} onOpenChange={(next) => setOpen(saving ? false : next)} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Alterar etapa — atual: ${value.label}`}
          aria-busy={saving || undefined}
          className={`w-[calc(100%+1rem)] block px-2 py-1 -mx-2 rounded-md text-left hover:bg-muted data-[state=open]:bg-muted focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring ${
            saving ? 'cursor-progress' : ''
          } ${flash ? 'motion-safe:animate-flash' : ''}`}
        >
          {conteudo}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Etapa"
        className="w-64 p-2 flex flex-col overflow-hidden max-h-[min(32rem,calc(100dvh-1rem))]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          const alvo = listRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]') ?? picks()[0]
          alvo?.focus()
          alvo?.scrollIntoView({ block: 'nearest' })
        }}
      >
        <p className="shrink-0 text-xs font-medium text-muted-foreground px-1 pb-2 mb-1 border-b border-border text-center">
          Etapa
        </p>
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Etapas do Fluxo do Projeto"
          className="min-h-0 overflow-y-auto overscroll-contain"
          onKeyDown={onListKeyDown}
        >
          {options.map((option) => {
            const trancada = option.outcome?.kind === 'blocked'
            const dica = !option.active
              ? 'fora do quadro — não volta para cá'
              : option.key === 'finished' && !option.current
                ? 'conclui a tarefa'
                : null
            return (
              <StageItem
                key={option.key}
                lockLine={
                  option === primeiraTrancada && trava
                    ? `${
                        trava.pending.length === 1
                          ? 'Falta 1 objetivo obrigatório'
                          : `Faltam ${trava.pending.length} objetivos obrigatórios`
                      } em ${phaseLabel(trava.fromPhase)} para avançar`
                    : null
                }
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={option.current}
                  aria-current={option.current || undefined}
                  aria-disabled={trancada || undefined}
                  onClick={() => {
                    setOpen(false)
                    onChoose(option)
                  }}
                  className={`${pickerItem} ${
                    trancada ? 'text-muted-foreground cursor-not-allowed' : 'text-foreground'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${swatchOf(option.color)} ${trancada ? 'opacity-45' : ''}`}
                  />
                  <span className="flex-1 min-w-0">
                    {option.label}
                    {dica && <span className="block text-xs text-muted-foreground">{dica}</span>}
                  </span>
                  {option.current ? (
                    <Check aria-hidden="true" className="w-4 h-4 shrink-0" />
                  ) : trancada ? (
                    <Lock aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-faint" />
                  ) : null}
                </button>
              </StageItem>
            )
          })}
        </ul>
        {tagLabel && (
          <p className="shrink-0 flex gap-1.5 mt-1 pt-2 px-1 border-t border-border text-xs leading-[1.4] text-muted-foreground">
            <Info aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-px text-faint" />
            <span>Mudar de etapa tira o status “{tagLabel}”.</span>
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}

function StageItem({ lockLine, children }: { lockLine: string | null; children: ReactNode }) {
  return (
    <>
      {lockLine && (
        <li
          role="presentation"
          className="flex items-start gap-1.5 my-1 px-2 py-1.5 border-t border-dashed border-rose-200 dark:border-rose-900 text-xs leading-[1.4] text-rose-700 dark:text-rose-400"
        >
          <Lock aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>{lockLine}</span>
        </li>
      )}
      <li role="presentation">{children}</li>
    </>
  )
}
