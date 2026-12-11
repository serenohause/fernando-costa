import { PlainLink } from '@/components/shared/detail-window'
import { Sig } from '@/components/shared/Sigilo'
import { telHref } from '@/lib/contact-href'
import { isPrivate, privateText } from '@/lib/privacy'

/* O telefone como está gravado, ligável (`tel:` com os dígitos) quando tem dígito.
   Modo privacidade: "(••) •••••-••••", sem link (o `tel:` levaria o número). */
export default function PhoneText({ phone }: { phone: string }) {
  if (isPrivate()) return <Sig className="whitespace-nowrap">{privateText('phone', phone)}</Sig>
  const href = telHref(phone)
  return href ? <PlainLink href={href}>{phone}</PlainLink> : <>{phone}</>
}
