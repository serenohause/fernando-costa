import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { InfoTip, type InfoTipProps } from '@/components/shared/info-tip'

/* Porta de projeto-original/src/components/shared/DataTable.jsx. */

// Columns that should be hidden on mobile (secondary info)
const MOBILE_HIDDEN_HEADERS = [
  'Localização',
  'Origem',
  'Prob.',
  'Etapa',
  'Previsão',
  'Cidade / Estado',
  'Tipo',
  'Prazos de Projeto',
  'Resp. Negociação',
  'Responsável',
  'Projeto',
  'Contrato',
]

export type Column<T> = {
  header: string
  /* A dica "i" do cabeçalho (prototypes/dicas.html): depois do texto, 13px. */
  dica?: InfoTipProps['dica']
  cell?: (row: T) => ReactNode
  accessor?: keyof T
}

export default function DataTable<T extends { id?: string }>({
  columns,
  data,
  isLoading,
  onRowClick,
  emptyMessage = 'Nenhum registro encontrado',
  rowRef,
  rowClassName,
  rowKey,
}: {
  columns: Column<T>[]
  data: T[]
  /* Quando duas linhas podem compartilhar o mesmo `id` — a lista do CRM mostra
     o titular e as pessoas do cadastro dele, todas apontando para o mesmo
     cadastro (0102) — quem chama diz qual é a chave de cada linha. */
  rowKey?: (row: T) => string
  isLoading?: boolean
  onRowClick?: (row: T) => void
  emptyMessage?: string
  /*
    As duas existem para `?focus=<id>`: a busca global manda a pessoa para a
    lista já apontando um registro, e quem sabe rolar até ele é a linha. Ficam
    aqui, e não em cada tela, porque três listas usam este componente — e a
    terceira a copiar a lógica seria a que esqueceria uma metade.

    Opcionais: quem não usa foco não passa nada e nada muda.
  */
  rowRef?: (id: string) => (node: HTMLTableRowElement | null) => void
  rowClassName?: (row: T) => string
}) {
  if (isLoading) {
    return (
      /* v4: `shadow-xs` == `shadow-sm` do v3, que é o que o original usa aqui. */
      <Card className="bg-card border-0 shadow-xs overflow-hidden">
        <div className="p-4 space-y-4">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </Card>
    )
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <Card className="bg-card border-0 shadow-xs overflow-hidden">
        <div className="overflow-x-auto w-full">
          <Table className="min-w-full">
            <TableHeader>
              <TableRow className="bg-elevated hover:bg-elevated">
                {columns.map((column, index) => (
                  <TableHead
                    key={index}
                    className={`text-xs font-semibold text-soft uppercase tracking-wider whitespace-nowrap ${
                      MOBILE_HIDDEN_HEADERS.includes(column.header) ? 'hidden md:table-cell' : ''
                    }`}
                  >
                    {column.dica ? (
                      <span className="inline-flex items-center gap-1">
                        {column.header}
                        <InfoTip dica={column.dica} label={column.header} size="sm" />
                      </span>
                    ) : (
                      column.header
                    )}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="text-center py-12 text-muted-foreground">
                    {emptyMessage}
                  </TableCell>
                </TableRow>
              ) : (
                data.map((row, rowIndex) => (
                  /*
                    O hover da linha era `whileHover={{ backgroundColor: 'rgba(248,250,252,1)' }}`:
                    slate-50 cravado em JS, que no tema escuro pintava a linha de
                    quase branco sob texto claro. rgb(248,250,252) é exatamente o
                    valor claro de `--elevated`, então `hover:bg-elevated` com o
                    `transition-colors` que já existia dá o mesmo resultado no
                    tema claro e passa a seguir o tema no escuro.
                  */
                  <motion.tr
                    key={rowKey?.(row) ?? row.id ?? rowIndex}
                    ref={row.id && rowRef ? rowRef(row.id) : undefined}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: rowIndex * 0.05, duration: 0.2 }}
                    className={`border-b border-border transition-colors hover:bg-elevated ${onRowClick ? 'cursor-pointer focus-visible:outline-hidden focus-visible:bg-elevated focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring' : ''} ${rowClassName?.(row) ?? ''}`}
                    onClick={() => onRowClick && onRowClick(row)}
                    /* Linha que abre algo é alcançável pelo teclado: Tab chega
                       nela e Enter abre (a ficha, desde o padrão de janelas).
                       Só o Enter nascido NA linha — o de um botão dentro dela é
                       do botão. */
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            if (event.key !== 'Enter' || event.target !== event.currentTarget) return
                            event.preventDefault()
                            onRowClick(row)
                          }
                        : undefined
                    }
                  >
                    {columns.map((column, colIndex) => (
                      <TableCell
                        key={colIndex}
                        className={`py-4 ${
                          MOBILE_HIDDEN_HEADERS.includes(column.header) ? 'hidden md:table-cell' : ''
                        }`}
                      >
                        {column.cell ? column.cell(row) : column.accessor ? String(row[column.accessor] ?? '') : null}
                      </TableCell>
                    ))}
                  </motion.tr>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </motion.div>
  )
}
