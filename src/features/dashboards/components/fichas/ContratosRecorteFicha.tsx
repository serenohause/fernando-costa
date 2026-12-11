import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredSection,
  FooterButton,
  MetaItem,
  WindowBody,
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
import { formatCurrencyWhole } from '@/lib/format'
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
  contrato) e "Ver na tela de Contratos" com Aprovados e o mesmo período.

  FILTRO DA LISTA (prototypes/janelas-filtro.html): com mais de 5 linhas, a
  faixa só com a busca (número, cliente), e o rodapé leva a busca.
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
    text: (row) => [row.contract_number, row.client?.name],
    money: (row) => row.total_value ?? 0,
  })
  return (
    <>
      <WindowHeader
        title={contratosRecorteTitle(def).title}
        meta={<MetaItem icon={Calendar}>{contratosRecorteSubtitle(def, today)}</MetaItem>}
      />
      <WindowBody>
        <CutSummary>
          <CutNumber label="Valor fechado" value={formatCurrencyWhole(total)} />
          <CutNumber small label="Contratos fechados" value={rows.length} />
        </CutSummary>
        {rows.length === 0 ? (
          <EmptyLine icon={Inbox}>Nenhum contrato fechado neste período.</EmptyLine>
        ) : (
          <FilteredSection filter={filter} label="Contratos" searchIn="número, cliente" noun={['contrato', 'contratos']}>
            {(shown, highlight) => (
              <EntityList>
                {shown.map((contract, i) => (
                  <ContractEntityRow
                    key={contract.id}
                    contract={contract}
                    card={false}
                    first={i === 0}
                    highlight={highlight}
                  />
                ))}
              </EntityList>
            )}
          </FilteredSection>
        )}
      </WindowBody>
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
