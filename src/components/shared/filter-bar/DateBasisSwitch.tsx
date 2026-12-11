import { cn } from '@/lib/utils'

/*
  O SEGMENTADO DO TOPO DO PERÍODO ("Vencimento | Pagamento"): qual data o
  período recorta. Desenho do `.viewseg` de prototypes/filtros.html — o mesmo
  seletor Lista | Kanban de Contratos —, aqui ocupando a largura do painel.

  Escolher aplica na hora e NÃO fecha o painel: a pessoa troca a régua e ainda
  escolhe o período. Botões com `aria-pressed` dentro de um grupo rotulado.
*/
export function DateBasisSwitch<T extends string>({
  label,
  value,
  options,
  onChange,
  dataTour,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (next: T) => void
  dataTour?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-tour={dataTour}
      className="flex w-full gap-0.5 rounded-lg border border-border bg-card p-[3px]"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex h-[1.875rem] flex-1 cursor-pointer items-center justify-center rounded-[calc(var(--radius)-3px)] px-2.5 text-[0.8125rem] font-medium text-soft',
            'hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-muted aria-pressed:text-foreground',
            'max-sm:h-10',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
