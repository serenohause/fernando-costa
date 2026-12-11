import type { DetailLabel } from '@/components/shared/detail-window'
import ContratosRecorteFicha, {
  useContratosRecorteLabel,
} from '@/features/dashboards/components/fichas/ContratosRecorteFicha'
import ProjetosRecorteFicha, {
  useProjetosRecorteLabel,
} from '@/features/dashboards/components/fichas/ProjetosRecorteFicha'
import { isContratosRecorteId, isProjetosRecorteId, legacyLateActivitiesId } from '@/features/dashboards/recortes'
import RecorteFicha, { useRecorteLabel } from '@/features/financial/components/fichas/RecorteFicha'
import AtividadesRecorteFicha, {
  useAtividadesRecorteLabel,
} from '@/features/activities/components/fichas/AtividadesRecorteFicha'
import { isAtvRecorte } from '@/features/activities/recortes'
import NegociacoesRecorteFicha, {
  useNegociacoesRecorteLabel,
} from '@/features/pipeline/components/fichas/NegociacoesRecorteFicha'
import { isNegRecorte } from '@/features/pipeline/recortes'

/*
  UM TIPO DE JANELA, CINCO DONOS: o recorte (`recorte:<id>`) é a "lista por
  trás de um número", e o número pode ser dinheiro (financial/recortes.ts),
  projeto ou contrato (dashboards/recortes.ts), negociação
  (pipeline/recortes.ts) ou atividade (activities/recortes.ts). O prefixo do id
  decide quem desenha; o que sobra é financeiro.

  A MIGALHA chama os três rótulos sempre, na mesma ordem (regra dos hooks), e
  fica com o que reconheceu o id; os que não reconhecem não leem nada.
*/
export function useAnyRecorteLabel(rawId: string): DetailLabel | null {
  const id = legacyLateActivitiesId(rawId) ?? rawId
  const projetos = useProjetosRecorteLabel(id)
  const contratos = useContratosRecorteLabel(id)
  const negociacoes = useNegociacoesRecorteLabel(id)
  const atividades = useAtividadesRecorteLabel(id)
  const outro =
    isProjetosRecorteId(id) || isContratosRecorteId(id) || isNegRecorte(id) || isAtvRecorte(id)
  const financeiro = useRecorteLabel(outro ? '' : id)
  if (isNegRecorte(id)) return negociacoes
  if (isAtvRecorte(id)) return atividades
  return projetos ?? contratos ?? financeiro
}

export default function AnyRecorteFicha({ id: rawId }: { id: string }) {
  /* O link antigo de "Atividades atrasadas" (recorte de projetos) abre o de
     atividades: ver `legacyLateActivitiesId`. */
  const id = legacyLateActivitiesId(rawId) ?? rawId
  if (isProjetosRecorteId(id)) return <ProjetosRecorteFicha id={id} />
  if (isContratosRecorteId(id)) return <ContratosRecorteFicha id={id} />
  if (isNegRecorte(id)) return <NegociacoesRecorteFicha id={id} />
  if (isAtvRecorte(id)) return <AtividadesRecorteFicha id={id} />
  return <RecorteFicha id={id} />
}
