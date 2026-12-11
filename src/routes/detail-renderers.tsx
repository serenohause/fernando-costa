import {
  BookOpen,
  FileText,
  FolderKanban,
  ListFilter,
  Receipt,
  ReceiptText,
  SquareCheckBig,
  UserRound,
} from 'lucide-react'
import { type DetailRenderers } from '@/components/shared/detail-window'
import ContratoFicha, { useContratoLabel } from '@/features/contracts/components/fichas/ContratoFicha'
import ClienteFicha, { useClienteLabel } from '@/features/crm/components/fichas/ClienteFicha'
import ContaPagarFicha, { useContaPagarLabel } from '@/features/financial/components/fichas/ContaPagarFicha'
import RecorteFicha, { useRecorteLabel } from '@/features/financial/components/fichas/RecorteFicha'
import ParcelaFicha, { useParcelaLabel } from '@/features/financial/components/fichas/ParcelaFicha'
import DiarioExterno, { useDiarioLabel } from '@/features/projects/components/fichas/DiarioExterno'
import ProjetoFicha, { useProjetoLabel } from '@/features/projects/components/fichas/ProjetoFicha'
import TarefaFicha, { useTarefaLabel } from '@/features/projects/components/fichas/TarefaFicha'

/*
  O MAPA DOS TIPOS DA JANELA DE DETALHE — cada feature entrega a sua ficha, e é
  AQUI que elas se encontram.

  Por que na camada de rotas, e não registradas por cada feature num mapa
  global: o host mora em `components/shared` e as fichas importam
  `components/shared` (EntityLink, as peças da janela). Se o host importasse as
  fichas, seria ciclo; se cada feature se registrasse sozinha num objeto global,
  o registro dependeria de algum arquivo ter sido importado antes da primeira
  janela abrir — e esquecer um não quebra a compilação, só deixa a janela vazia.
  Aqui o `Record<DetailKind, …>` obriga um renderizador por tipo, e quem importa
  todas as features já é a camada de rotas.

  Tipo, ícone, largura e substantivo são os do protótipo (TYPES, janelas.html).
*/

export const DETAIL_RENDERERS: DetailRenderers = {
  recorte: {
    word: 'Recorte',
    icon: ListFilter,
    size: 'recorte',
    noun: 'a lista',
    useLabel: useRecorteLabel,
    View: RecorteFicha,
  },
  parcela: {
    word: 'Parcela',
    icon: Receipt,
    size: 'ficha',
    noun: 'a parcela',
    useLabel: useParcelaLabel,
    View: ParcelaFicha,
  },
  'conta-pagar': {
    word: 'Conta a pagar',
    icon: ReceiptText,
    size: 'ficha',
    noun: 'a conta',
    useLabel: useContaPagarLabel,
    View: ContaPagarFicha,
  },
  contrato: {
    word: 'Contrato',
    icon: FileText,
    size: 'ficha',
    noun: 'o contrato',
    useLabel: useContratoLabel,
    View: ContratoFicha,
  },
  projeto: {
    word: 'Projeto',
    icon: FolderKanban,
    size: 'ficha',
    noun: 'o projeto',
    useLabel: useProjetoLabel,
    View: ProjetoFicha,
  },
  cliente: {
    word: 'Cliente',
    icon: UserRound,
    size: 'ficha',
    noun: 'o cliente',
    useLabel: useClienteLabel,
    View: ClienteFicha,
  },
  tarefa: {
    word: 'Tarefa',
    icon: SquareCheckBig,
    size: 'ficha',
    noun: 'a tarefa',
    useLabel: useTarefaLabel,
    View: TarefaFicha,
  },
  diario: {
    word: 'Diário do Projeto',
    icon: BookOpen,
    size: 'diario',
    noun: 'o diário',
    useLabel: useDiarioLabel,
    External: DiarioExterno,
  },
}
