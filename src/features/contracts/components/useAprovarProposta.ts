import { toast } from 'sonner'
import { describeContractFunctionError, useApproveContract } from '../hooks'

/*
  "Aprovar Proposta" do menu da lista de Contratos, com as mesmas mensagens,
  para ser o mesmo gesto na ficha do contrato.

  Aprovar cria o projeto e o cartão do Fluxo, e o aviso precisa dizer isso: o
  gesto agora tem efeito em duas telas que a pessoa não está olhando.
*/
export function useAprovarProposta() {
  const approveMutation = useApproveContract()

  const aprovar = (contractId: string) => {
    approveMutation.mutate(contractId, {
      onSuccess: (result) => {
        if (result.outcome === 'created') {
          toast.success(
            `Contrato aprovado. Projeto "${result.projectName}" criado em Projetos` +
              (result.taskCreated ? ', com o cartão no Fluxo do Projeto.' : '.'),
          )
        } else {
          toast.success(
            `Contrato aprovado. O projeto "${result.projectName}" já existia e foi atualizado` +
              (result.taskCreated ? ', e o cartão do Fluxo foi criado.' : '.'),
          )
        }
      },
      onError: (error) => toast.error('Erro ao aprovar: ' + describeContractFunctionError(error)),
    })
  }

  return { aprovar, pendente: approveMutation.isPending }
}
