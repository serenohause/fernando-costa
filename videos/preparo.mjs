/* Dados que uma aula usa sem mostrar sendo criados, montados pela tela do app
   antes de a gravação começar. Sem cursor nem pausa: ninguém assiste. */

export async function criarCliente(pagina, APP_URL, nome, { telefone = '11977771234', cidade = 'Campinas', uf = 'SP' } = {}) {
  await pagina.goto(APP_URL + '/Clients')
  await pagina.locator('[data-tour="crm-new"]').click()
  const d = pagina.getByRole('dialog')
  await d.locator('#name').fill(nome)
  await d.locator('#phone').pressSequentially(telefone)
  await d.locator('#address_city').fill(cidade)
  await d.locator('#address_state').pressSequentially(uf)
  if (!(await d.locator('#address_country').inputValue())) await d.locator('#address_country').fill('Brasil')
  await d.getByRole('button', { name: 'Criar Cliente' }).click()
  await d.waitFor({ state: 'hidden', timeout: 15000 })
}
