import { ArrowUpRight, FolderOpen } from 'lucide-react'
import {
  EntityLink,
  MetaItem,
  NoteBox,
  Pill,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  FooterButton,
  useDetailWindow,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { usePhaseLabel } from '@/features/kanban/hooks'
import { createPageUrl } from '@/lib/page-url'
import { useTaskSummary } from '../../hooks'

/*
  FICHA DA TAREFA — PROVISÓRIA.

  A ficha de verdade é o cartão do TaskDetailDialog dentro da janela (protótipo,
  "FICHA DA TAREFA"), e ela depende de extrair o diálogo de dentro do
  TaskKanban, que está sendo mexido por outra entrega. Até lá o nível `tarefa`
  existe — a pilha, a migalha e o link da ficha do projeto já funcionam — e
  mostra o cabeçalho da tarefa com a porta para o Fluxo do Projeto, onde o
  cartão abre hoje (`/Tasks?focus=<id>`).

  TROCAR ESTE ARQUIVO pela ficha completa quando o TaskDetailDialog sair do
  TaskKanban; o registro em src/routes/detail-renderers.tsx não muda.
*/
export function useTarefaLabel(id: string): DetailLabel | null {
  const { data } = useTaskSummary(id)
  return data ? { crumb: 'Tarefa', title: data.title } : null
}

export default function TarefaFicha({ id }: { id: string }) {
  const query = useTaskSummary(id)
  const phaseLabel = usePhaseLabel()
  const { goTo } = useDetailWindow()

  return (
    <WindowQuery query={query}>
      {(task) => (
        <>
          <WindowHeader
            metaFirst
            title={task.title}
            meta={
              <>
                <Pill>{phaseLabel(task.phase)}</Pill>
                {task.project ? (
                  <MetaItem icon={FolderOpen}>
                    <EntityLink to={{ kind: 'projeto', id: task.project.id }}>{task.project.name}</EntityLink>
                  </MetaItem>
                ) : null}
              </>
            }
          />
          <WindowBody>
            <NoteBox>O cartão completo desta tarefa abre no Fluxo do Projeto.</NoteBox>
          </WindowBody>
          <WindowFooter>
            <FooterButton primary onClick={() => goTo(`${createPageUrl('Tasks')}?focus=${task.id}`)}>
              Abrir no Fluxo do Projeto
              <ArrowUpRight aria-hidden="true" />
            </FooterButton>
          </WindowFooter>
        </>
      )}
    </WindowQuery>
  )
}
