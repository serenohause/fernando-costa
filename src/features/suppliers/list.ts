/*
  Regras do cadastro de fornecedores que não tocam no Supabase. Busca,
  tipologia, nível de parceria e status viram WHERE em `useSuppliers`.

  Fica fora do componente pela regra do CLAUDE.md — lógica não mora no JSX — e
  fora de hooks.ts porque não toca no Supabase.
*/

/*
  Os fornecedores SUGERIDOS para uma categoria de item de orçamento
  (ItemOrcamentoForm.jsx:43-47).

  A regra é a do original, inclusive o que ela tem de estranho:

  1. Sem categoria escolhida, a lista é a lista inteira.
  2. Com categoria, ficam os do MESMO valor (é o enum compartilhado
     `supplier_category` que torna a comparação possível — migration 0048) que
     não estejam inativos.
  3. Se ninguém sobrar, a lista volta a ser a INTEIRA, inclusive os inativos —
     é o `filtrados.length > 0 ? filtrados : fornecedores` do original.

  CONSEQUÊNCIA HERDADA, registrada na migration 0048: item de categoria
  `waterproofing`, `drywall_plaster`, `facade_cladding` ou `pool_cladding` nunca
  terá sugestão própria, porque fornecedor nenhum pode ter essas tipologias — cai
  sempre no item 3.

  Mora aqui, e não na feature de orçamento, porque é uma pergunta sobre o
  CADASTRO DE FORNECEDORES; quem a faz é a tela de orçamento.
*/
export function suggestSuppliersForCategory<T extends { category: string; status: string }>(
  suppliers: T[],
  category: string | null | undefined,
): T[] {
  if (!category) return suppliers

  const matching = suppliers.filter(
    (supplier) => supplier.category === category && supplier.status !== 'inactive',
  )
  return matching.length > 0 ? matching : suppliers
}
