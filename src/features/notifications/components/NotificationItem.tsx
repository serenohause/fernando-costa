import { privateName } from '@/lib/privacy'
import { CalendarClock, Check, ChevronRight, FolderOpen, UserPlus } from 'lucide-react'
import { useOpenDetail } from '@/components/shared/detail-window'
import { rotuloDaEspecie, rotuloDeQuando } from '../agrupar'
import type { NotificationRow } from '../types'

/*
  A LINHA DE AVISO — porte literal da `.notif` de
  prototypes/notificacoes-sino.html.

  A LINHA NÃO É UMA ÂNCORA, e isso é estrutura e não estilo: dentro dela existe o
  botão de marcar como lida, e botão dentro de link é HTML inválido (e, no React,
  um <Link> que engole o clique do <Button>). Então o link é o CORPO do texto,
  esticado por `after:inset-0` para cobrir a linha inteira, e o visto fica numa
  camada acima (`z-[1]` no lado direito). Resultado: a linha toda é clicável,
  existe um único alvo de teclado para "ir para a tarefa", e o visto continua
  sendo um controle separado.

  O ladrilho de espécie NÃO sobe de camada de propósito: ele fica sob o alvo
  esticado, para que clicar nele também leve à tarefa.
*/

/*
  PARA ONDE O CLIQUE LEVA: a FICHA DA TAREFA, na janela de detalhe, sem sair da
  tela em que a pessoa está (padrão de janelas, prototypes/janelas.html). Antes
  o sino levava ao Fluxo do Projeto com `?focus=<id>`, porque o cartão aberto
  era estado local do quadro; desde que ele virou o nível `tarefa` da janela,
  a tarefa tem endereço próprio (`?ficha=tarefa:<id>`).
*/

/*
  Cor e ícone de cada espécie, lado a lado, porque é esse par que distingue
  "nova" de "em atraso" sem ler texto. As cores são tokens do tema
  (`--species-*`), portados do protótipo para o `@theme` de src/index.css.
*/
const ESPECIE = {
  task_assigned: {
    Icon: UserPlus,
    ladrilho:
      'bg-species-new-surface border-species-new-border text-species-new-ink',
    tinta: 'text-species-new-ink',
  },
  task_overdue: {
    Icon: CalendarClock,
    ladrilho:
      'bg-species-late-surface border-species-late-border text-species-late-ink',
    tinta: 'text-species-late-ink',
  },
} as const

export default function NotificationItem({
  aviso,
  compacto,
  ultimo,
  onMarcarLido,
  onAbrir,
}: {
  aviso: NotificationRow
  /*
    `compacto` é a folha de baixo do celular, e não um palpite de largura: em
    360px o nome do projeto já ocupa a linha inteira, e cortá-lo para caber a
    data perderia justamente o que identifica a tarefa. Então projeto e data
    quebram em duas linhas, e a seta sai porque a linha inteira já é o alvo de
    toque.
  */
  compacto?: boolean
  /* A última linha do painel não tem borda de baixo — ver o comentário em
     NotificationPanel.tsx, onde a conta é feita. */
  ultimo?: boolean
  onMarcarLido: (id: string) => void
  /*
    O CLIQUE NA LINHA FAZ DUAS COISAS, e quem as junta é o painel: leva à
    tarefa e dá baixa no aviso.

    Era só navegar, e quem usa relatou que marcar à mão depois é estranho:
    abrir a tarefa já é a prova de que o aviso foi visto. O visto da linha
    continua existindo para o caso contrário, que é dar baixa sem sair da tela
    (a "área própria" do protótipo, seção 4, item 7).
  */
  onAbrir: () => void
}) {
  const lida = aviso.read_at !== null
  const { Icon, ladrilho, tinta } = ESPECIE[aviso.kind]

  /*
    TAREFA APAGADA DEPOIS DO AVISO — `task_id` nulo (a FK é
    `on delete set null`, migration 0120). O aviso continua legível pelas cópias
    de título e de projeto que a linha carrega, e é só o link que deixa de
    existir: não há cartão para onde ir. O protótipo não desenha este caso; o
    tratamento vem do que o banco garante.
  */
  const destino = aviso.task_id
  const openDetail = useOpenDetail()

  const corpo = (
    <>
      <span className={`block text-[0.6875rem] font-semibold uppercase tracking-[0.05em] mb-0.5 ${lida ? 'text-muted-foreground' : tinta}`}>
        {rotuloDaEspecie(aviso)}
      </span>
      <span
        className={`block text-sm truncate ${lida ? 'font-normal text-muted-foreground' : 'font-medium text-foreground'}`}
      >
        {aviso.task_title}
      </span>
      {/*
        TAREFA SEM PROJETO é caso previsto do banco desde a 0032, e o protótipo
        não o desenha: `project_name` nulo. A pasta e o separador saem junto com
        o nome — ícone de pasta sozinho, apontando para nada, leria como dado
        que não carregou. O "quando" fica, porque ele não depende de projeto.
      */}
      <span
        className={`flex items-center gap-1.5 mt-[0.1875rem] text-xs min-w-0 ${lida ? 'text-faint' : 'text-soft'}`}
      >
        {aviso.project_name !== null && (
          <>
            <FolderOpen aria-hidden="true" className="w-3 h-3 shrink-0 text-faint" />
            {/* Modo privacidade: o projeto costuma levar o nome do cliente. */}
            <span className="truncate">{privateName('project', null, aviso.project_name)}</span>
          </>
        )}
        {!compacto && (
          <>
            {aviso.project_name !== null && (
              <span aria-hidden="true" className="text-faint">
                ·
              </span>
            )}
            <span
              className={`whitespace-nowrap tabular-nums ${lida ? 'text-faint' : 'text-muted-foreground'}`}
            >
              {rotuloDeQuando(aviso)}
            </span>
          </>
        )}
      </span>
      {compacto && (
        <span className="flex items-center gap-1.5 mt-[0.1875rem] text-xs min-w-0">
          <span
            className={`whitespace-nowrap tabular-nums ${lida ? 'text-faint' : 'text-muted-foreground'}`}
          >
            {rotuloDeQuando(aviso)}
          </span>
        </span>
      )}
    </>
  )

  return (
    <div
      className={`group/notif relative flex items-start gap-3 py-3 transition-colors hover:bg-muted has-[[data-notif-alvo]:focus-visible]:inset-ring-1 has-[[data-notif-alvo]:focus-visible]:inset-ring-ring ${
        ultimo ? '' : 'border-b border-border'
      } ${compacto ? 'pl-3.5 pr-2' : 'px-4'} ${destino ? 'cursor-pointer' : ''}`}
    >
      <span aria-hidden="true" className={`shrink-0 w-8 h-8 flex items-center justify-center rounded-md border ${lida ? 'bg-muted border-border text-faint' : ladrilho}`}>
        <Icon className="w-4 h-4" />
      </span>

      {destino ? (
        <button
          type="button"
          data-notif-alvo=""
          onClick={() => {
            onAbrir()
            openDetail({ kind: 'tarefa', id: destino })
          }}
          className="flex-1 min-w-0 block cursor-pointer border-0 bg-transparent p-0 text-left [font:inherit] text-inherit outline-none after:absolute after:inset-0 after:content-['']"
        >
          {corpo}
        </button>
      ) : (
        <span className="flex-1 min-w-0 block">{corpo}</span>
      )}

      <span className="relative z-[1] shrink-0 flex items-center gap-0.5 self-center">
        {/*
          O VISTO E O PONTO SÓ EXISTEM NA NÃO LIDA. É o que o protótipo faz: ao
          marcar como lida, os dois saem da linha e sobra a seta. Nada de visto
          desligado nem de ponto vazado — a linha não muda de altura, e por isso
          marcar como lida não reorganiza a lista debaixo do dedo.

          `hover-none:opacity-100` é o `@media (hover: none)` do protótipo: em
          tela de toque não existe hover, e controle que só aparece no hover é
          controle que não existe.
        */}
        {!lida && (
          <>
            <button
              type="button"
              aria-label="Marcar como lida"
              onClick={() => onMarcarLido(aviso.id)}
              className="h-7 w-7 inline-flex items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-[opacity,background-color] hover:bg-accent hover:text-accent-foreground focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring group-hover/notif:opacity-100 group-focus-within/notif:opacity-100 hover-none:opacity-100"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <span role="img" aria-label="Não lida" className="w-2 h-2 rounded-full bg-counter" />
          </>
        )}
        {!compacto && destino && (
          <span
            aria-hidden="true"
            className="text-faint opacity-0 transition-opacity group-hover/notif:opacity-100 hover-none:opacity-100"
          >
            <ChevronRight className="w-4 h-4" />
          </span>
        )}
      </span>
    </div>
  )
}
