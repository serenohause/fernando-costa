import { useState } from 'react'
import { ArrowUpRight, MapPin, Pencil, Users } from 'lucide-react'
import {
  EmptyLine,
  EntityLink,
  EntityList,
  Field,
  Fields,
  FilteredSection,
  FooterButton,
  MetaItem,
  MutedText,
  People,
  Person,
  Pill,
  PlainLink,
  Section,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  initialsOf,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { Badge } from '@/components/ui/badge'
import { useMenuPermissions } from '@/features/auth/hooks'
import { useClientContracts } from '@/features/contracts/hooks'
import ContractEntityRow from '@/features/contracts/components/fichas/ContractEntityRow'
import { usePhaseLabel, usePhaseOptions } from '@/features/kanban/hooks'
import { useClientProjectSummaries } from '@/features/projects/hooks'
import ProjectEntityRow from '@/features/projects/components/fichas/ProjectEntityRow'
import { projectDims, projectText } from '@/features/projects/list-filter'
import { CONTRACT_STATUS, CONTRACT_TYPE, LEAD_SOURCE, labelOf, type ContractType } from '@/lib/enums'
import { formatDateBR } from '@/lib/format'
import { createPageUrl } from '@/lib/page-url'
import { mailtoHref } from '@/lib/contact-href'
import { useClient, useClientPeople } from '../../hooks'
import { relationshipLabel } from '../../people'
import type { Client } from '../../types'
import EditarCliente from '../EditarCliente'
import PhoneText from '../PhoneText'
import { Sig } from '@/components/shared/Sigilo'
import { isPrivate, privateDoc, privateName, privateText } from '@/lib/privacy'
import { clientKindText } from './ClientEntityRow'

/*
  FICHA DO CLIENTE — RESUMIDA (prototypes/janelas.html, `vCliente`).

  Dados principais · Pessoas · Projetos · Contratos, cada projeto e contrato
  abrindo a própria ficha na mesma janela. A página inteira do cliente continua
  sendo a /ClientDetail: o rodapé leva até ela. Editar é o ClientForm de hoje,
  para quem edita o menu `crm` (a regra da página do cliente).

  "CIDADE" é a do endereço do cadastro (`address_city`/`address_state`), a mesma
  que a página do cliente mostra.
*/
export function useClienteLabel(id: string): DetailLabel | null {
  const { data } = useClient(id)
  const name = data ? privateName('client', data.id, data.name) : ''
  return data ? { crumb: name, title: name } : null
}

function cidade(client: Client): string | null {
  const parts = [client.address_city, client.address_state].filter(Boolean)
  return parts.length ? parts.join(' / ') : null
}

function Pessoas({ clientId }: { clientId: string }) {
  const peopleQuery = useClientPeople(clientId)
  const people = peopleQuery.data ?? []
  return (
    <Section title="Pessoas" aside={people.length || undefined}>
      {peopleQuery.isLoading ? (
        <EmptyLine>Carregando pessoas…</EmptyLine>
      ) : peopleQuery.isError ? (
        <EmptyLine>Não foi possível carregar as pessoas.</EmptyLine>
      ) : people.length ? (
        <People>
          {people.map((person) => (
            <Person
              key={person.id}
              initials={isPrivate() ? '' : initialsOf(person.name)}
              name={
                <>
                  <Sig>{privateName('person', person.id, person.name)}</Sig>
                  {person.is_contract_signer ? (
                    <>
                      {' '}
                      <Badge
                        variant="outline"
                        className="inline-flex border-border bg-elevated px-1.5 py-0 align-middle text-[0.6875rem] font-medium text-soft"
                      >
                        Assina o contrato
                      </Badge>
                    </>
                  ) : null}
                </>
              }
              role={
                person.phone ? (
                  <>
                    {relationshipLabel(person.relationship)} · <PhoneText phone={person.phone} />
                  </>
                ) : (
                  relationshipLabel(person.relationship)
                )
              }
            />
          ))}
        </People>
      ) : (
        <EmptyLine icon={Users}>Nenhuma pessoa cadastrada além do titular.</EmptyLine>
      )}
    </Section>
  )
}

/*
  PROJETOS E CONTRATOS com mais de 5 ganham, cada seção, a sua barra de filtro
  (prototypes/janelas-filtro-v2.html): Projetos com Status · Fase, Contratos com
  Status · Tipo; sem ordenar. Cliente de um projeto só não ganha nada.
*/
function Projetos({ clientId, clientName }: { clientId: string; clientName: string }) {
  const query = useClientProjectSummaries(clientId)
  const phaseLabel = usePhaseLabel()
  const phaseOptions = usePhaseOptions()
  const rows = query.data ?? []
  const dims = projectDims(phaseLabel, phaseOptions)
  const filter = useListFilter('projetos', rows, {
    noun: ['projeto', 'projetos'],
    text: projectText(phaseLabel),
    dims: [dims.status, dims.fase],
  })
  return (
    <FilteredSection
      filter={filter}
      label="Projetos"
      searchIn="projeto, fase, responsável"
      subtitle={clientName}
      aside={rows.length || undefined}
      fallback={
        query.isLoading ? (
          <EmptyLine>Carregando projetos…</EmptyLine>
        ) : query.isError ? (
          <EmptyLine>Não foi possível carregar os projetos.</EmptyLine>
        ) : rows.length ? null : (
          <EmptyLine>Nenhum projeto.</EmptyLine>
        )
      }
    >
      {(shown, highlight) => (
        <EntityList>
          {shown.map((project, i) => (
            <ProjectEntityRow key={project.id} project={project} card={false} first={i === 0} highlight={highlight} />
          ))}
        </EntityList>
      )}
    </FilteredSection>
  )
}

function Contratos({ clientId, clientName }: { clientId: string; clientName: string }) {
  const query = useClientContracts(clientId)
  const rows = query.data ?? []
  const filter = useListFilter('contratos', rows, {
    noun: ['contrato', 'contratos'],
    text: (contract) => [contract.contract_number, labelOf(CONTRACT_TYPE, contract.contract_type as ContractType)],
    dims: [
      {
        key: 'status',
        label: 'Status',
        many: 'status',
        get: (contract) => contract.status,
        options: Object.entries(CONTRACT_STATUS).map(([value, label]) => ({ value, label })),
      },
      {
        key: 'tipo',
        label: 'Tipo',
        many: 'tipos',
        get: (contract) => contract.contract_type,
        options: Object.entries(CONTRACT_TYPE).map(([value, label]) => ({ value, label })),
      },
    ],
  })
  return (
    <FilteredSection
      filter={filter}
      label="Contratos"
      searchIn="número, tipo"
      subtitle={clientName}
      aside={rows.length || undefined}
      fallback={
        query.isLoading ? (
          <EmptyLine>Carregando contratos…</EmptyLine>
        ) : query.isError ? (
          <EmptyLine>Não foi possível carregar os contratos.</EmptyLine>
        ) : rows.length ? null : (
          <EmptyLine>Nenhum contrato.</EmptyLine>
        )
      }
    >
      {(shown, highlight) => (
        <EntityList>
          {shown.map((contract, i) => (
            <ContractEntityRow key={contract.id} contract={contract} card={false} first={i === 0} highlight={highlight} />
          ))}
        </EntityList>
      )}
    </FilteredSection>
  )
}

function Conteudo({ client }: { client: Client }) {
  const { canEdit } = useMenuPermissions('crm')
  const { goTo } = useDetailWindow()
  const [editando, setEditando] = useState(false)
  const kind = clientKindText(client.client_type)
  const place = cidade(client)
  const company = client.client_type === 'company'

  return (
    <>
      <WindowHeader
        title={<Sig>{privateName('client', client.id, client.name)}</Sig>}
        meta={
          <>
            {kind ? <Pill>{kind}</Pill> : null}
            {client.company_trade_name?.trim() ? (
              <MutedText>{privateName('client', `${client.id}:fantasia`, client.company_trade_name)}</MutedText>
            ) : null}
            {place ? <MetaItem icon={MapPin}>{place}</MetaItem> : null}
            <MutedText>Cliente desde {formatDateBR(client.created_at)}</MutedText>
          </>
        }
      />
      <WindowBody>
        <Section title="Dados principais">
          <Fields>
            <Field label="Telefone">{client.phone ? <PhoneText phone={client.phone} /> : null}</Field>
            <Field label="E-mail" wideMobile>
              {client.email ? (
                isPrivate() ? (
                  <Sig>{privateText('email', client.email)}</Sig>
                ) : (
                  <PlainLink href={mailtoHref(client.email)}>{client.email}</PlainLink>
                )
              ) : null}
            </Field>
            <Field label={company ? 'CNPJ' : 'CPF'}>{client.tax_id ? <Sig>{privateDoc(client.tax_id)}</Sig> : null}</Field>
            <Field label="Cidade">{place}</Field>
            <Field label="Origem">{client.lead_source ? labelOf(LEAD_SOURCE, client.lead_source) : null}</Field>
            <Field label="Indicado por">
              {client.referrer_name?.trim() ? (
                client.referrer_client_id ? (
                  <EntityLink to={{ kind: 'cliente', id: client.referrer_client_id }}>
                    {client.referrer_name}
                  </EntityLink>
                ) : (
                  <Sig>{privateName('person', null, client.referrer_name)}</Sig>
                )
              ) : null}
            </Field>
          </Fields>
        </Section>
        <Pessoas clientId={client.id} />
        <Projetos clientId={client.id} clientName={privateName('client', client.id, client.name)} />
        <Contratos clientId={client.id} clientName={privateName('client', client.id, client.name)} />
      </WindowBody>
      <WindowFooter>
        {canEdit ? (
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
        ) : null}
        <FooterButton primary onClick={() => goTo(createPageUrl('ClientDetail') + `?id=${client.id}`)}>
          Abrir página do cliente
          <ArrowUpRight aria-hidden="true" />
        </FooterButton>
      </WindowFooter>

      {editando ? <EditarCliente client={client} onClose={() => setEditando(false)} /> : null}
    </>
  )
}

export default function ClienteFicha({ id }: { id: string }) {
  const query = useClient(id)
  return <WindowQuery query={query}>{(client) => <Conteudo client={client} />}</WindowQuery>
}
