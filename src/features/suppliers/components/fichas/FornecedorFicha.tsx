import { Sig, SigNote } from '@/components/shared/Sigilo'
import { isPrivate, privateName, privateStreet, privateText } from '@/lib/privacy'
import { useMemo, useState } from 'react'
import { Pencil, Phone, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import StatusBadge from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DescText,
  EmptyLine,
  Field,
  Fields,
  FooterButton,
  FooterDangerButton,
  MutedText,
  Pill,
  Section,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import {
  COMMISSION_PAYMENT_TERM,
  PARTNERSHIP_MODEL,
  PARTNERSHIP_TIER,
  SUPPLIER_CATEGORY,
  SUPPLIER_STATUS,
  labelOf,
} from '@/lib/enums'
import { formatCurrencyBRL, formatDateBR } from '@/lib/format'
import {
  describeDatabaseError,
  useDeleteSupplier,
  useSetSupplierStatus,
  useSupplierCommissionTotals,
  useSupplierDetail,
  useUpdateSupplier,
} from '../../hooks'
import type { SupplierInput, SupplierRow } from '../../types'
import SupplierForm, { toFormValues } from '../SupplierForm'
import { TIER_BADGE } from '../supplier-styles'

/*
  FICHA DO FORNECEDOR — o conteúdo do antigo SupplierDrawer (porta do
  FornecedorDrawer.jsx) na janela central, no molde das fichas
  (prototypes/janelas.html): cabeçalho com tipologia e nível, as mesmas seções
  na mesma ordem (Marcas Representadas, Contato Comercial, Parceria Comercial,
  Logística, Métricas, Observações) e as ações no rodapé.

  As seções viraram grade de campos (o `Fields` das fichas) no lugar das caixas
  cinza de linha a linha do drawer; o vazio vira "—", como em toda ficha, em vez
  de a linha sumir.

  RODAPÉ — WhatsApp para todos; Inativar/Reativar, Excluir e Editar só para
  quem edita o menu `suppliers` (`can_edit_menu`, migration 0050), como no
  drawer. Excluir confirma e fecha a janela; fornecedor com histórico de cotação
  não sai (o banco recusa e a frase aponta o Inativar).
*/
export function useFornecedorLabel(id: string): DetailLabel | null {
  const { data } = useSupplierDetail(id)
  const name = data ? privateName('supplier', data.id, data.name) : ''
  return data ? { crumb: name, title: name } : null
}

function Conteudo({ supplier }: { supplier: SupplierRow }) {
  const { canEdit } = useMenuPermissions('suppliers')
  const { close } = useDetailWindow()
  const commissionTotalsQuery = useSupplierCommissionTotals()
  const statusMutation = useSetSupplierStatus()
  const deleteMutation = useDeleteSupplier()
  const updateMutation = useUpdateSupplier()
  const [editando, setEditando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const initialData = useMemo(() => toFormValues(supplier), [supplier])

  const commissionReceived = commissionTotalsQuery.data?.get(supplier.id)?.commission_received_total
  const whatsappUrl = supplier.contact_whatsapp
    ? `https://wa.me/55${supplier.contact_whatsapp.replace(/\D/g, '')}`
    : null

  const toggleStatus = () =>
    statusMutation.mutate(
      { id: supplier.id, status: supplier.status === 'active' ? 'inactive' : 'active' },
      { onError: (error) => toast.error('Erro ao alterar status: ' + describeDatabaseError(error)) },
    )

  const confirmDelete = () =>
    deleteMutation.mutate(supplier.id, {
      onSuccess: () => {
        setExcluindo(false)
        close()
        toast.success('Fornecedor excluído')
      },
      onError: (error) => toast.error('Erro ao excluir: ' + describeDatabaseError(error)),
    })

  const handleSubmit = (input: SupplierInput) =>
    updateMutation.mutate(
      { id: supplier.id, input },
      {
        onSuccess: () => {
          setEditando(false)
          toast.success('Fornecedor atualizado com sucesso')
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )

  return (
    <>
      <WindowHeader
        title={<Sig>{privateName('supplier', supplier.id, supplier.name)}</Sig>}
        meta={
          <>
            <Badge variant="outline" className={TIER_BADGE[supplier.partnership_tier]}>
              <Star className="mr-1 size-3" aria-hidden="true" />
              {labelOf(PARTNERSHIP_TIER, supplier.partnership_tier)}
            </Badge>
            <Pill>{labelOf(SUPPLIER_CATEGORY, supplier.category)}</Pill>
            <StatusBadge
              status={labelOf(SUPPLIER_STATUS, supplier.status)}
              tone={supplier.status === 'active' ? 'emerald' : 'neutral'}
            />
          </>
        }
      />
      <WindowBody>
        <Section title="Marcas Representadas">
          {supplier.brands.length ? (
            <div className="flex flex-wrap gap-1.5">
              {supplier.brands.map((brand) => (
                <Pill key={brand.id}>{brand.name}</Pill>
              ))}
            </div>
          ) : (
            <EmptyLine>Nenhuma marca cadastrada.</EmptyLine>
          )}
        </Section>
        <Section title="Contato Comercial">
          <Fields>
            <Field label="Contato">
              {supplier.contact_name ? <Sig>{privateName('person', null, supplier.contact_name)}</Sig> : null}
            </Field>
            <Field label="WhatsApp">
              {supplier.contact_whatsapp ? <Sig className="whitespace-nowrap">{privateText('phone', supplier.contact_whatsapp)}</Sig> : null}
            </Field>
            <Field label="E-mail">
              {supplier.contact_email ? <Sig>{privateText('email', supplier.contact_email)}</Sig> : null}
            </Field>
            <Field label="Telefone">{supplier.phone ? <Sig className="whitespace-nowrap">{privateText('phone', supplier.phone)}</Sig> : null}</Field>
            <Field label="Site/Instagram">
              {supplier.website ? <Sig>{privateText('link', supplier.website)}</Sig> : null}
            </Field>
          </Fields>
        </Section>
        <Section title="Parceria Comercial">
          <Fields>
            <Field label="Modelo de Parceria">
              {supplier.partnership_model ? labelOf(PARTNERSHIP_MODEL, supplier.partnership_model) : null}
            </Field>
            {/* Zero não é "sem valor": comissão de 0% é acordo fechado. */}
            <Field label="% Comissão">
              {supplier.commission_percent == null ? null : (
                <Sig>{privateText('percent', `${supplier.commission_percent}%`)}</Sig>
              )}
            </Field>
            <Field label="Desconto Padrão">
              {supplier.standard_discount_percent == null ? null : (
                <Sig>{privateText('percent', `${supplier.standard_discount_percent}%`)}</Sig>
              )}
            </Field>
            <Field label="Prazo Pagamento Comissão">
              {supplier.commission_payment_term ? (
                isPrivate() ? (
                  <Sig>••••</Sig>
                ) : (
                  labelOf(COMMISSION_PAYMENT_TERM, supplier.commission_payment_term)
                )
              ) : null}
            </Field>
          </Fields>
        </Section>
        <Section title="Logística">
          <Fields>
            <Field label="Cidade">{supplier.city}</Field>
            <Field label="Estado">{supplier.state}</Field>
            <Field label="Prazo Médio de Entrega">{supplier.average_delivery_time}</Field>
            <Field label="Endereço Showroom" wide>
              {supplier.address ? <Sig>{privateStreet(supplier.address)}</Sig> : null}
            </Field>
            <Field label="Atende fora de Fortaleza">{supplier.serves_outside_fortaleza ? 'Sim' : 'Não'}</Field>
            <Field label="Tem Showroom">{supplier.has_showroom ? 'Sim' : 'Não'}</Field>
          </Fields>
        </Section>
        <Section title="Métricas">
          <Fields>
            <Field label="Total Comissão Recebida">
              {commissionReceived ? <Sig>{formatCurrencyBRL(commissionReceived)}</Sig> : null}
            </Field>
            <Field label="Último Pedido">
              {supplier.last_order_date ? formatDateBR(supplier.last_order_date) : null}
            </Field>
            <Field label="Status">{labelOf(SUPPLIER_STATUS, supplier.status)}</Field>
          </Fields>
        </Section>
        <Section title="Observações">
          {supplier.notes?.trim() ? (
            <SigNote>
              <DescText>{supplier.notes}</DescText>
            </SigNote>
          ) : (
            <MutedText>Sem observações.</MutedText>
          )}
        </Section>
      </WindowBody>
      {whatsappUrl || canEdit ? (
        <WindowFooter>
          {canEdit ? (
            <>
              <FooterDangerButton onClick={() => setExcluindo(true)}>
                <Trash2 aria-hidden="true" />
                Excluir
              </FooterDangerButton>
              <FooterButton onClick={toggleStatus} disabled={statusMutation.isPending}>
                {supplier.status === 'active' ? 'Inativar' : 'Reativar'}
              </FooterButton>
              <FooterButton onClick={() => setEditando(true)}>
                <Pencil aria-hidden="true" />
                Editar
              </FooterButton>
            </>
          ) : null}
          {/* Modo privacidade: o número não vai para o `href` (a barra de status
              do navegador o mostraria); o clique abre a conversa do mesmo jeito. */}
          {whatsappUrl && isPrivate() ? (
            <FooterButton primary onClick={() => window.open(whatsappUrl, '_blank', 'noopener,noreferrer')}>
              <Phone aria-hidden="true" />
              WhatsApp
            </FooterButton>
          ) : whatsappUrl ? (
            <FooterButton primary asChild>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <Phone aria-hidden="true" />
                WhatsApp
              </a>
            </FooterButton>
          ) : null}
        </WindowFooter>
      ) : null}

      {editando ? (
        <SupplierForm
          open
          onClose={() => setEditando(false)}
          onSubmit={handleSubmit}
          initialData={initialData}
          isLoading={updateMutation.isPending}
        />
      ) : null}

      <AlertDialog open={excluindo} onOpenChange={setExcluindo}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir fornecedor</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o fornecedor{' '}
              <strong>{privateName('supplier', supplier.id, supplier.name)}</strong>? Esta ação não pode ser
              desfeita. Fornecedor que já cotou ou foi escolhido em item de orçamento não pode ser excluído — nesse
              caso, use Inativar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-red-600 text-white hover:bg-red-700">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export default function FornecedorFicha({ id }: { id: string }) {
  const query = useSupplierDetail(id)
  return <WindowQuery query={query}>{(supplier) => <Conteudo supplier={supplier} />}</WindowQuery>
}
