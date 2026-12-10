import type { ContractRow } from './types'

/*
  A ordenação da lista de contratos, fora do componente.

  ORDEM (Contracts.jsx:68-83): contrato arrastado tem `display_order` e vem
  primeiro, na ordem em que foi arrastado; o resto cai no critério seguinte, que
  é o NÚMERO do contrato em ordem decrescente — comparado pelos dígitos, porque
  "FC-2026-018" e "2024-001" não se comparam como texto.

  A única tradução: no original o teste é `ordem_exibicao !== undefined`, porque
  o base44 simplesmente não devolve o campo quando ele nunca foi gravado. Aqui a
  coluna existe e é nula até alguém arrastar (migration 0029), então o teste é
  por nulo. Mesmo desfecho em tela.

  O filtro de status e a busca em memória (`filterContracts`) saíram com o
  padrão de filtro (prototypes/filtros.html): busca, período e Responsável
  rodam no banco (`useContractMatches`), e o chip de status recorta na tela.
*/
function orderNumber(contract: ContractRow): number {
  const digits = (contract.contract_number || '0').replace(/\D/g, '')
  return Number.parseInt(digits, 10) || 0
}

export function sortContracts(contracts: ContractRow[]): ContractRow[] {
  return [...contracts].sort((a, b) => {
    if (a.display_order != null && b.display_order != null) {
      return a.display_order - b.display_order
    }
    if (a.display_order != null) return -1
    if (b.display_order != null) return 1
    return orderNumber(b) - orderNumber(a)
  })
}
