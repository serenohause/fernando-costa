import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { FFPROBE, PIPER, VOZ } from './config.mjs'

export function duracao(arquivo) {
  return Number(
    execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', arquivo])
      .toString()
      .trim(),
  )
}

/* O que o texto da legenda escreve e a voz precisa ouvir de outro jeito. */
const PRONUNCIA = [
  [/HausOne/g, 'Ráus Uân'],
  [/\bCRM\b/g, 'cê érre ême'],
  [/Pipeline/g, 'Páip láin'],
  [/e-mail/g, 'iméil'],
]
export const pronunciar = (texto) => PRONUNCIA.reduce((t, [de, para]) => t.replace(de, para), texto)

/* Uma faixa por cena. A duração de cada uma é o que dá o ritmo da gravação. */
export function narrar(cenas, pasta) {
  mkdirSync(pasta, { recursive: true })
  return cenas.map((cena, i) => {
    if (!cena.fala) return { arquivo: null, segundos: 0 }
    const arquivo = resolve(pasta, `fala-${String(i).padStart(2, '0')}.wav`)
    execFileSync(PIPER, ['--model', VOZ, '--output_file', arquivo, '--length_scale', '1.08', '--sentence_silence', '0.35'], {
      input: pronunciar(cena.fala),
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    return { arquivo, segundos: duracao(arquivo) }
  })
}
