import { PlainLink } from '@/components/shared/detail-window'
import { telHref } from '@/lib/contact-href'

/* O telefone como está gravado, ligável (`tel:` com os dígitos) quando tem dígito. */
export default function PhoneText({ phone }: { phone: string }) {
  const href = telHref(phone)
  return href ? <PlainLink href={href}>{phone}</PlainLink> : <>{phone}</>
}
