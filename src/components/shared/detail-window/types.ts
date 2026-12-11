import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { DetailKind, DetailRef } from './refs'

/*
  O QUE CADA TIPO DE JANELA ENTREGA AO HOST.

  O host (DetailWindowHost) não conhece feature nenhuma: quem monta o mapa
  `DetailRenderers` é a camada de rotas (src/routes/detail-renderers.tsx), que
  já é quem importa todas as telas. Assim `components/shared` não importa
  `features/*` — que importam `components/shared` —, e um tipo novo de ficha é
  uma entrada a mais no mapa, cobrada pelo compilador (`Record<DetailKind, …>`).

  - `word`, `icon`, `noun`: o cabeçalho do tipo ("PARCELA"), o esqueleto e a
    frase de erro ("Não foi possível carregar a parcela").
  - `size`: a largura do protótipo — recorte 40rem, ficha 45rem, diário 60rem.
  - `useLabel`: o texto da migalha e o `title` dela, para os níveis que NÃO
    estão na tela. Hook de leitura, que reaproveita o cache da própria ficha.
  - `View`: o nível inteiro (cabeçalho, corpo, rodapé), montado com as peças de
    `parts.tsx`, que já tratam carregando e erro no formato do protótipo.
  - `external`: o tipo não se desenha DENTRO da janela, e sim por cima dela,
    com o componente que já existe (hoje só o Diário, que abre a gaveta
    ProjectDiaryDrawer como está). O host mantém a janela no nível de baixo e
    chama `onClose` → voltar um nível quando a gaveta fecha.
*/
export type DetailSize = 'recorte' | 'ficha' | 'diario'

export type DetailLabel = { crumb: string; title: string }

export type DetailViewProps = { id: string }

export type DetailExternalProps = { id: string; onClose: () => void }

export type DetailRenderer = {
  word: string
  icon: LucideIcon
  size: DetailSize
  noun: string
  useLabel: (id: string) => DetailLabel | null
  View?: ComponentType<DetailViewProps>
  External?: ComponentType<DetailExternalProps>
}

export type DetailRenderers = Record<DetailKind, DetailRenderer>

export type DetailWindowApi = {
  stack: DetailRef[]
  /* Pilha nova, de um nível — o gesto de quem está FORA da janela. */
  open: (ref: DetailRef) => void
  /* Seguir um link de DENTRO: empilha, ou corta até a entidade se ela já está
     na pilha. */
  push: (ref: DetailRef) => void
  /* Um nível para trás (o "← Voltar"); no primeiro nível, fecha. */
  back: () => void
  /* Volta até o nível `index` (a migalha). */
  backTo: (index: number) => void
  /* Fecha a janela inteira (X, Esc, clique fora). */
  close: () => void
  /* Sai da janela para uma tela ("Ver na tela de Recebíveis", "Abrir página
     do cliente"). */
  goTo: (href: string) => void
}
