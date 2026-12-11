import type { DetailLabel } from '@/components/shared/detail-window'
import ContratosRecorteFicha, {
  useContratosRecorteLabel,
} from '@/features/dashboards/components/fichas/ContratosRecorteFicha'
import ProjetosRecorteFicha, {
  useProjetosRecorteLabel,
} from '@/features/dashboards/components/fichas/ProjetosRecorteFicha'
import { isContratosRecorteId, isProjetosRecorteId } from '@/features/dashboards/recortes'
import RecorteFicha, { useRecorteLabel } from '@/features/financial/components/fichas/RecorteFicha'

/*
  UM TIPO DE JANELA, TRÊS DONOS: o recorte (`recorte:<id>`) é a "lista por trás
  de um número", e o número pode ser dinheiro (financial/recortes.ts), projeto
  ou contrato (dashboards/recortes.ts). O prefixo do id decide quem desenha —
  `projetos.`, `contratos.` ou o resto, que é financeiro.

  A MIGALHA chama os três rótulos sempre, na mesma ordem (regra dos hooks), e
  fica com o que reconheceu o id; os que não reconhecem não leem nada.
*/
export function useAnyRecorteLabel(id: string): DetailLabel | null {
  const projetos = useProjetosRecorteLabel(id)
  const contratos = useContratosRecorteLabel(id)
  const financeiro = useRecorteLabel(id)
  return projetos ?? contratos ?? financeiro
}

export default function AnyRecorteFicha({ id }: { id: string }) {
  if (isProjetosRecorteId(id)) return <ProjetosRecorteFicha id={id} />
  if (isContratosRecorteId(id)) return <ContratosRecorteFicha id={id} />
  return <RecorteFicha id={id} />
}
