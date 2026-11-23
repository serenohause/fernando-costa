import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FFMPEG, FPS } from './config.mjs'

const ff = (args) => execFileSync(FFMPEG, ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] })

/* Quadros do screencast viram vídeo de taxa fixa: cada quadro dura até o
   seguinte, e o trecho é recortado entre `inicio` e `fim` (segundos do relógio). */
export function quadrosParaVideo({ quadros, inicio, fim, saida, lista, fadeIn = 0, fadeOut = 0 }) {
  const uteis = quadros.filter((q) => q.t <= fim)
  const primeiro = uteis.findLastIndex((q) => q.t <= inicio)
  const trecho = uteis.slice(Math.max(primeiro, 0))
  const linhas = []
  trecho.forEach((q, i) => {
    const de = Math.max(q.t, inicio)
    const ate = i + 1 < trecho.length ? trecho[i + 1].t : fim
    linhas.push(`file '${q.arquivo}'`, `duration ${Math.max(ate - de, 0.001).toFixed(4)}`)
  })
  linhas.push(`file '${trecho.at(-1).arquivo}'`)
  writeFileSync(lista, linhas.join('\n'))
  const total = fim - inicio
  const filtros = [`fps=${FPS}`, 'scale=1920:1080:flags=lanczos', 'format=yuv420p']
  if (fadeIn) filtros.push(`fade=t=in:st=0:d=${fadeIn}`)
  if (fadeOut) filtros.push(`fade=t=out:st=${(total - fadeOut).toFixed(3)}:d=${fadeOut}`)
  ff(['-f', 'concat', '-safe', '0', '-i', lista, '-vf', filtros.join(','), '-t', total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-r', String(FPS), saida])
  return total
}

/* Efeitos sonoros sintetizados aqui, sem arquivo de terceiros: um "whoosh" de
   ruído rosa filtrado e um toque de dois senos com decaimento. */
export function efeitos(pasta) {
  const whoosh = resolve(pasta, 'whoosh.wav')
  const toque = resolve(pasta, 'toque.wav')
  ff(['-f', 'lavfi', '-i', 'anoisesrc=color=pink:duration=1.1:amplitude=0.9:seed=7',
    '-af', 'highpass=f=250,lowpass=f=5200,afade=t=in:st=0:d=0.45:curve=qsin,afade=t=out:st=0.45:d=0.65:curve=exp,volume=0.55,aformat=sample_rates=48000:channel_layouts=stereo',
    whoosh])
  ff(['-f', 'lavfi', '-i', 'sine=frequency=1046.5:duration=1.6', '-f', 'lavfi', '-i', 'sine=frequency=1568:duration=1.6',
    '-filter_complex', '[0][1]amix=inputs=2:weights=1 0.45,afade=t=in:st=0:d=0.006,afade=t=out:st=0.02:d=1.55:curve=exp,volume=0.5,aformat=sample_rates=48000:channel_layouts=stereo',
    toque])
  return { whoosh, toque }
}

/* Junta vídeos (mesmo formato) e põe a trilha: cada som no seu instante. */
export function finalizar({ videos, sons, duracaoTotal, lista, saida }) {
  writeFileSync(lista, videos.map((v) => `file '${v}'`).join('\n'))
  const entradas = ['-f', 'concat', '-safe', '0', '-i', lista]
  sons.forEach((s) => entradas.push('-i', s.arquivo))
  const partes = sons.map((s, i) => {
    const ms = Math.round(s.em * 1000)
    return `[${i + 1}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${s.volume ?? 1},adelay=${ms}|${ms}[a${i}]`
  })
  const mix = `${sons.map((_, i) => `[a${i}]`).join('')}amix=inputs=${sons.length}:normalize=0:duration=longest,` +
    `loudnorm=I=-16:TP=-1.5:LRA=11,apad[aout]`
  ff([...entradas, '-filter_complex', [...partes, mix].join(';'), '-map', '0:v', '-map', '[aout]',
    '-t', duracaoTotal.toFixed(3), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-movflags', '+faststart', saida])
}
