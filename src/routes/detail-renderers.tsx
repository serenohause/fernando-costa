import {
  Activity,
  BookOpen,
  FileText,
  FolderKanban,
  IdCard,
  ListFilter,
  Receipt,
  ReceiptText,
  SquareCheckBig,
  Store,
  TrendingUp,
  UserRound,
} from 'lucide-react'
import { type DetailRenderers } from '@/components/shared/detail-window'
import AtividadeFicha, { useAtividadeLabel } from '@/features/activities/components/fichas/AtividadeFicha'
import ContratoFicha, { useContratoLabel } from '@/features/contracts/components/fichas/ContratoFicha'
import ClienteFicha, { useClienteLabel } from '@/features/crm/components/fichas/ClienteFicha'
import ContaPagarFicha, { useContaPagarLabel } from '@/features/financial/components/fichas/ContaPagarFicha'
import ParcelaFicha, { useParcelaLabel } from '@/features/financial/components/fichas/ParcelaFicha'
import DiarioFicha, { useDiarioLabel } from '@/features/projects/components/fichas/DiarioFicha'
import ProjetoFicha, { useProjetoLabel } from '@/features/projects/components/fichas/ProjetoFicha'
import TarefaFicha, { useTarefaLabel } from '@/features/projects/components/fichas/TarefaFicha'
import AnyRecorteFicha, { useAnyRecorteLabel } from './recorte-renderer'
import NegociacaoFicha, { useNegociacaoLabel } from '@/features/pipeline/components/fichas/NegociacaoFicha'
import FornecedorFicha, { useFornecedorLabel } from '@/features/suppliers/components/fichas/FornecedorFicha'
import ColaboradorFicha, { useColaboradorLabel } from '@/features/team/components/fichas/ColaboradorFicha'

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
    useLabel: useAnyRecorteLabel,
    View: AnyRecorteFicha,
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
    View: DiarioFicha,
  },
  negociacao: {
    word: 'Negociação',
    icon: TrendingUp,
    size: 'ficha',
    noun: 'a negociação',
    useLabel: useNegociacaoLabel,
    View: NegociacaoFicha,
  },
  atividade: {
    word: 'Atividade',
    icon: Activity,
    size: 'ficha',
    noun: 'a atividade',
    useLabel: useAtividadeLabel,
    View: AtividadeFicha,
  },
  colaborador: {
    word: 'Colaborador',
    icon: IdCard,
    size: 'ficha',
    noun: 'o colaborador',
    useLabel: useColaboradorLabel,
    View: ColaboradorFicha,
  },
  fornecedor: {
    word: 'Fornecedor',
    icon: Store,
    size: 'ficha',
    noun: 'o fornecedor',
    useLabel: useFornecedorLabel,
    View: FornecedorFicha,
  },
}
