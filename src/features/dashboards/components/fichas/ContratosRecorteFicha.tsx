import { privateName } from '@/lib/privacy'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredCut,
  FooterButton,
  MetaItem,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
} from '@/components/shared/detail-window'
import ContractEntityRow from '@/features/contracts/components/fichas/ContractEntityRow'
import type { ContractRow } from '@/features/contracts/types'
import { CONTRACT_STATUS, CONTRACT_TYPE } from '@/lib/enums'
import { formatCurrencyWhole, formatDayMonth } from '@/lib/format'
import { cmpText } from '@/lib/list-filter'
import { todayLocal } from '@/lib/period'
import { useClosedContractsRecorte } from '../../hooks'
import {
  contratosRecorteScreen,
  contratosRecorteSubtitle,
  contratosRecorteTitle,
  parseContratosRecorte,
  type ContratosRecorte,
} from '../../recortes'

/*
  RECORTE DE CONTRATOS — "Contratos fechados" e "Valor fechado" do Comercial da
  Visão Geral (prototypes/janelas.html, `vRecorte`): o valor fechado e a
  quantidade no resumo, as linhas de contrato (cada uma abre a ficha do
  contrato) e "Ver na tela de Contratos" com o mesmo período.

  FILTRO DA LISTA (prototypes/janelas-filtro-v2.html): com mais de 5 linhas, a
  barra com a busca (número, cliente) e os menus Status · Cliente · Tipo;
  ordena por valor (padrão), assinatura e número. O rodapé leva a busca;
  status, cliente e tipo a tela não entende como o recorte (lá o chip de
  status é um só, e o recorte junta três).
*/
export function useContratosRecorteLabel(id: string): DetailLabel | null {
  const def = parseContratosRecorte(id)
  return def ? contratosRecorteTitle(def) : null
}

function Conteudo({ def, rows }: { def: ContratosRecorte; rows: ContractRow[] }) {
  const { goTo } = useDetailWindow()
  const today = todayLocal()
  const screen = contratosRecorteScreen(def, today)
  const total = rows.reduce((sum, row) => sum + (row.total_value ?? 0), 0)
  const filter = useListFilter('lista', rows, {
    noun: ['contrato', 'contratos'],
    text: (row) => [row.contract_number, row.client?.name],
    money: (row) => row.total_value ?? 0,
    dims: [
      {
        key: 'status',
        label: 'Status',
        many: 'status',
        get: (row) => row.status,
        options: Object.entries(CONTRACT_STATUS).map(([value, label]) => ({ value, label })),
      },
      {
        key: 'cliente',
        label: 'Cliente',
        many: 'clientes',
        get: (row) =>
          row.client ? { value: row.client.id, label: privateName('client', row.client.id, row.client.name) } : null,
      },
      {
        key: 'tipo',
        label: 'Tipo',
        many: 'tipos',
        get: (row) => row.contract_type,
        options: Object.entries(CONTRACT_TYPE).map(([value, label]) => ({ value, label })),
      },
    ],
    sorts: [
      { key: 'valor', label: 'Valor', dir: 'maior primeiro', cmp: (a, b) => (b.total_value ?? 0) - (a.total_value ?? 0) },
      {
        key: 'assinatura',
        label: 'Assinatura',
        dir: 'mais recente primeiro',
        cmp: (a, b) => cmpText(b.signature_date, a.signature_date),
        note: (row) => (row.signature_date ? `assinado em ${formatDayMonth(row.signature_date)}` : 'sem assinatura'),
      },
      { key: 'numero', label: 'Número', dir: 'menor primeiro', cmp: (a, b) => cmpText(a.contract_number, b.contract_number) },
    ],
  })
  return (
    <>
      <WindowHeader
        title={contratosRecorteTitle(def).title}
        meta={<MetaItem icon={Calendar}>{contratosRecorteSubtitle(def, today)}</MetaItem>}
      />
      <FilteredCut
        filter={filter}
        label="Contratos"
        searchIn="número, cliente"
        subtitle={contratosRecorteTitle(def).title}
        summary={
          <CutSummary>
            <CutNumber label="Valor fechado" value={formatCurrencyWhole(total)} dica="jr-contratos" />
            <CutNumber small label="Contratos fechados" value={rows.length} />
          </CutSummary>
        }
        empty={<EmptyLine icon={Inbox}>Nenhum contrato fechado neste período.</EmptyLine>}
      >
        {(shown, highlight, noteOf) => (
          <EntityList>
            {shown.map((contract, i) => (
              <ContractEntityRow
                key={contract.id}
                contract={contract}
                card={false}
                first={i === 0}
                highlight={highlight}
                note={noteOf(contract)}
              />
            ))}
          </EntityList>
        )}
      </FilteredCut>
      <WindowFooter>
        <FooterButton onClick={() => goTo(filter.screenHref(screen.href))}>
          {screen.label}
          <ArrowUpRight aria-hidden="true" />
        </FooterButton>
      </WindowFooter>
    </>
  )
}

function Fechados({ def }: { def: ContratosRecorte }) {
  const query = useClosedContractsRecorte(def)
  return <WindowQuery query={query}>{(rows) => <Conteudo def={def} rows={rows} />}</WindowQuery>
}

export default function ContratosRecorteFicha({ id }: { id: string }) {
  const def = parseContratosRecorte(id)
  if (!def) return <WindowError onRetry={() => undefined} />
  return <Fechados key={id} def={def} />
}
