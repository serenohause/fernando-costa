/* `mailto:`/`tel:` dos contatos. O telefone vai só com os dígitos. */
export function mailtoHref(email: string): string {
  return `mailto:${email.trim()}`
}

export function telHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  return digits ? `tel:${digits}` : null
}
