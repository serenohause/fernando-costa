import { Hourglass, RotateCcw, Tag, type LucideIcon } from 'lucide-react'
import type { TaskPriority } from '@/lib/enums'
import type { TaskChecklistItem, TaskRow } from './types'

/*
  O DESENHO QUE O CARTÃO DO QUADRO E A FICHA DA TAREFA DIVIDEM. Morava dentro do
  TaskKanban; saiu quando o detalhe da tarefa virou ficha da janela, para os
  dois lerem a mesma cor e o mesmo ícone.
*/

/*
  O ÍCONE DE CADA STATUS continua no código, e é a única parte dele que continua.
  Nome e cor viraram cadastro na migration 0097; ícone não, porque escolher um
  ícone numa lista de centenas é uma tela inteira, e o pedido foi nome e cor.

  Os dois de fábrica mantêm os ícones da versão nova. O status que o escritório
  criar recebe `Tag` — genérico de propósito: um ícone emprestado de outro status
  diria uma coisa errada sobre ele.
*/
const TAG_ICONS: Record<string, LucideIcon> = {
  in_review: RotateCcw,
  awaiting_client: Hourglass,
}

export const tagIconOf = (key: string): LucideIcon => TAG_ICONS[key] ?? Tag

/* As iniciais do responsável no rodapé do cartão vêm de `../initials`, que o
   detalhe da tarefa também usa. */

export const PRIORITY_STYLES: Record<TaskPriority, string> = {
  high: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900',
  medium:
    'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900',
  low: 'bg-elevated text-soft border-border',
}

/* Os itens da etapa em que a tarefa está, na ordem gravada. `display_order` é
   anulável, e o original ordena do mesmo jeito (`(a.ordem || 0)`). */
export function currentChecklist(task: TaskRow): TaskChecklistItem[] {
  return task.checklist
    .filter((item) => item.phase === task.phase)
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
}
