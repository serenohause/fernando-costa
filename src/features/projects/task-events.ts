/* Caminho relativo, e não o alias `@/`: este módulo é puro e os testes o
   importam direto no Node, que não conhece o alias do Vite. */
import { TASK_PRIORITY, WORK_STATUS, labelOf } from '../../lib/enums.ts'
import { formatDateBR } from '../../lib/format.ts'

/*
  O HISTÓRICO DO CARTÃO EM PORTUGUÊS (migration 0104).

  O banco guarda o FATO — o tipo do evento e os valores de antes e depois —, e
  não a frase. Frase gravada envelhece: muda o jeito de escrever e o histórico
  antigo continua com o texto velho, e traduzir depois vira impossível. Aqui é
  onde o fato vira linha de texto.

  Rótulos de etapa e de status já vêm resolvidos do gatilho: os dois são
  cadastro que o escritório renomeia, e o histórico precisa dizer como era na
  época. Prioridade e situação são enums do código, e usam os mesmos rótulos do
  resto do sistema.
*/

export type TaskEventKind =
  | 'task_created'
  | 'title_changed'
  | 'description_changed'
  | 'due_date_changed'
  | 'start_date_changed'
  | 'priority_changed'
  | 'status_changed'
  | 'phase_changed'
  | 'responsible_changed'
  | 'operational_tag_changed'
  | 'hours_changed'
  | 'objective_added'
  | 'objectives_seeded'
  | 'objective_renamed'
  | 'objective_removed'
  | 'objective_completed'
  | 'objective_reopened'
  | 'objective_due_changed'
  | 'objective_assignee_added'
  | 'objective_assignee_removed'

export type TaskEventDetails = {
  title?: string | null
  from?: string | number | null
  to?: string | number | null
  person?: string | null
  count?: number | null
}

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '')

/* Data em branco vira "sem prazo": o histórico diz o que aconteceu, e tirar o
   prazo é um fato tão bom quanto pôr um. */
const data = (valor: unknown): string => {
  const bruto = texto(valor)
  return bruto === '' ? 'sem prazo' : formatDateBR(bruto.slice(0, 10))
}

const aspas = (valor: unknown, vazio = '—'): string => {
  const bruto = texto(valor)
  return bruto === '' ? vazio : `“${bruto}”`
}

export function describeTaskEvent(kind: string, details: TaskEventDetails | null): string {
  const d = details ?? {}

  switch (kind) {
    case 'task_created':
      return 'criou a tarefa'
    case 'title_changed':
      return `renomeou a tarefa para ${aspas(d.to)}`
    case 'description_changed':
      return 'alterou a descrição'
    case 'due_date_changed':
      return `mudou o prazo de ${data(d.from)} para ${data(d.to)}`
    case 'start_date_changed':
      return `mudou a data de início de ${data(d.from)} para ${data(d.to)}`
    case 'priority_changed':
      return `mudou a prioridade para ${labelOf(TASK_PRIORITY, texto(d.to))}`
    case 'status_changed':
      return `mudou a situação para ${labelOf(WORK_STATUS, texto(d.to))}`
    case 'phase_changed':
      return `moveu de ${aspas(d.from, 'nenhuma etapa')} para ${aspas(d.to)}`
    case 'responsible_changed':
      return texto(d.to) === ''
        ? 'tirou o responsável da tarefa'
        : `passou a tarefa para ${texto(d.to)}`
    case 'operational_tag_changed':
      return texto(d.to) === ''
        ? `tirou o status ${aspas(d.from)}`
        : `marcou o status ${aspas(d.to)}`
    case 'hours_changed':
      return `mudou as horas estimadas para ${d.to ?? '—'}`
    case 'objective_added':
      return `adicionou o objetivo ${aspas(d.title)}`
    case 'objectives_seeded':
      return `criou ${d.count ?? 0} objetivos da etapa`
    case 'objective_renamed':
      return `renomeou o objetivo ${aspas(d.from)} para ${aspas(d.to)}`
    case 'objective_removed':
      return `removeu o objetivo ${aspas(d.title)}`
    case 'objective_completed':
      return `concluiu o objetivo ${aspas(d.title)}`
    case 'objective_reopened':
      return `reabriu o objetivo ${aspas(d.title)}`
    case 'objective_due_changed':
      return `mudou o prazo do objetivo ${aspas(d.title)} para ${data(d.to)}`
    case 'objective_assignee_added':
      return `pôs ${texto(d.person) || 'alguém'} no objetivo ${aspas(d.title)}`
    case 'objective_assignee_removed':
      return `tirou ${texto(d.person) || 'alguém'} do objetivo ${aspas(d.title)}`
    default:
      /* Evento novo no banco e tela antiga no navegador de alguém: melhor uma
         linha genérica do que a linha sumir do histórico. */
      return 'registrou uma alteração'
  }
}

/* ── O histórico como lista: ordem estável e as movimentações ──────────── */

/*
  A ORDEM EM QUE O GATILHO GRAVA (tasks_track_changes, migration 0104). Um
  UPDATE só — o do arraste, que grava etapa, situação e status operacional de
  uma vez — vira várias linhas com o MESMO `created_at`, e o banco as devolve em
  qualquer ordem entre si. Desempatar pelo id não serve (é uuid aleatório);
  desempatar pela ordem do gatilho, invertida, põe o que aconteceu "por último"
  dentro do mesmo instante no topo, como o resto da lista: status operacional,
  depois etapa, depois situação — a ordem do protótipo (fluxo-etapa.html).

  Tipo que não sai do gatilho de `tasks` (os de objetivo) vem de outra escrita,
  com outro instante; se empatar, fica antes, na ordem em que chegou.
*/
const ORDEM_DO_GATILHO = [
  'task_created',
  'title_changed',
  'description_changed',
  'due_date_changed',
  'start_date_changed',
  'priority_changed',
  'status_changed',
  'phase_changed',
  'responsible_changed',
  'operational_tag_changed',
  'hours_changed',
]

const posicaoNoGatilho = (kind: string): number => {
  const i = ORDEM_DO_GATILHO.indexOf(kind)
  return i < 0 ? ORDEM_DO_GATILHO.length : i
}

export type TaskEventLike = {
  kind: string
  details: TaskEventDetails | Record<string, unknown> | null
  created_at: string
}

/* Mais novo primeiro; no mesmo instante, a ordem do gatilho invertida. */
export function orderTaskEvents<T extends TaskEventLike>(entries: T[]): T[] {
  return entries.slice().sort((a, b) => {
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
    return posicaoNoGatilho(b.kind) - posicaoNoGatilho(a.kind)
  })
}

export type TaskHistoryLine<T> = {
  entry: T
  text: string
  /* Preenchido nas linhas que dizem "moveu de X para Y" — é o que o realce
     (seta no avatar, ponto da cor da etapa) desenha. */
  move: { from: string | null; to: string } | null
}

/*
  AS MOVIMENTAÇÕES ENTRE ETAPAS, incluindo as que entram e saem de "Finalizado".

  "Finalizado" não é etapa de tarefa: concluir grava `status = completed` e
  deixa a etapa onde estava (flow.ts). O gatilho, então, registra a conclusão
  como `status_changed` — e "mudou a situação para Concluída" não diz de onde a
  tarefa saiu. Esta função reescreve as duas pontas como movimento:

  - CONCLUIR: 'moveu de “<etapa>” para “Finalizado”'. A etapa de origem não está
    no evento (o gatilho grava só as situações de antes e depois); ela sai do
    próprio histórico. Andando do mais novo para o mais velho a partir da etapa
    ATUAL da tarefa, cada `phase_changed` diz em que etapa ela estava antes dele
    — e a conclusão não muda etapa, então a etapa da época é a que vale naquele
    ponto da caminhada. Sem etapa conhecida, fica 'moveu para “Finalizado”'.
  - REABRIR (sair de concluída): 'moveu de “Finalizado” para “<etapa>”', com a
    etapa em que a tarefa ficou. Se o mesmo UPDATE também mudou a etapa (soltar
    em outra coluna que não a de onde ela parou), o `phase_changed` do mesmo
    instante diria "moveu de “<onde parou>” para “<nova>”", e a pessoa nunca viu
    a tarefa em "<onde parou>": ela estava em Finalizado. As duas linhas viram
    uma só, a de Finalizado.

  O rótulo de hoje da etapa atual entra de fora (`currentPhaseLabel`); os da
  época vêm do gatilho, que os resolve no momento da gravação.
*/
export function describeTaskHistory<T extends TaskEventLike>(
  entries: T[],
  context: { currentPhaseLabel: string | null; finishedLabel: string },
): TaskHistoryLine<T>[] {
  const ordenadas = orderTaskEvents(entries)
  const linhas: TaskHistoryLine<T>[] = []
  let etapa = texto(context.currentPhaseLabel) || null

  let i = 0
  while (i < ordenadas.length) {
    const instante = ordenadas[i].created_at
    let fim = i
    while (fim < ordenadas.length && ordenadas[fim].created_at === instante) fim += 1
    const grupo = ordenadas.slice(i, fim)

    const detalhes = (entry: T) => (entry.details ?? {}) as TaskEventDetails
    const mudouEtapa = grupo.find((entry) => entry.kind === 'phase_changed')
    const depois = etapa
    const antes = mudouEtapa ? texto(detalhes(mudouEtapa).from) || null : etapa
    const reabriu =
      depois !== null &&
      grupo.some((entry) => entry.kind === 'status_changed' && texto(detalhes(entry).from) === 'completed')

    for (const entry of grupo) {
      const d = detalhes(entry)
      if (entry.kind === 'phase_changed') {
        if (reabriu) continue
        const de = texto(d.from) || null
        const para = texto(d.to)
        linhas.push({ entry, text: describeTaskEvent(entry.kind, d), move: { from: de, to: para } })
        continue
      }
      if (entry.kind === 'status_changed' && texto(d.to) === 'completed') {
        linhas.push({ entry, ...movimento(antes, context.finishedLabel) })
        continue
      }
      /* Sem a etapa de destino não há movimento para contar, e a linha fica a
         de sempre ("mudou a situação para …"). */
      if (entry.kind === 'status_changed' && texto(d.from) === 'completed' && depois) {
        linhas.push({ entry, ...movimento(context.finishedLabel, depois) })
        continue
      }
      linhas.push({ entry, text: describeTaskEvent(entry.kind, d), move: null })
    }

    etapa = antes
    i = fim
  }

  return linhas
}

function movimento(de: string | null, para: string): { text: string; move: { from: string | null; to: string } } {
  const origem = texto(de)
  const destino = texto(para)
  return {
    text: origem ? `moveu de ${aspas(origem)} para ${aspas(destino)}` : `moveu para ${aspas(destino)}`,
    move: { from: origem || null, to: destino },
  }
}
