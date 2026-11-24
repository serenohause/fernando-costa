import { homedir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const VIDEOS = resolve(RAIZ, 'videos')
export const BUILD = resolve(VIDEOS, '.build')

const OPT = resolve(homedir(), '.local/opt')

export const FFMPEG = process.env.FFMPEG ?? resolve(OPT, 'ffmpeg-dl/ffmpeg-7.0.2-amd64-static/ffmpeg')
export const FFPROBE = process.env.FFPROBE ?? resolve(OPT, 'ffmpeg-dl/ffmpeg-7.0.2-amd64-static/ffprobe')
export const PIPER = process.env.PIPER ?? resolve(OPT, 'piper-dl/piper/piper')
export const VOZ = process.env.VOZ ?? resolve(OPT, 'piper-dl/voices/pt_BR-faber-medium.onnx')

/* Bibliotecas de sistema que o Chrome sem tela pede e a máquina não tem
   (libnss3, libnspr4, libasound), extraídas dos .deb sem instalar nada. */
export const CHROME_LIBS = process.env.CHROME_LIBS ?? resolve(OPT, 'chrome-libs/root/usr/lib/x86_64-linux-gnu')

export const SAIDA = process.env.SAIDA ?? '/mnt/c/Users/hugoc/Downloads/aulas-hausone'

export const APP_URL = 'https://fernando-costa-23zg.vercel.app'
export const PROJETO_DE_DEV = 'muqaoymjsoyvwqfdanod'

/* Registros do banco de dev que não vêm do seed de teste e não podem aparecer
   em vídeo publicado. A gravação esconde da tela a linha, o cartão ou o item
   que os contém; o banco não é mexido. Decisão do usuário em 24/11/2026. */
export const OCULTAR = ['André Fellype', 'Teste api 2026', 'Cliente Teste Duas Obras']

/* 1536x864 com fator 1,25 sai 1920x1080: a interface fica maior que num
   monitor full HD comum, e o texto continua legível no vídeo. */
export const VIEWPORT = { width: 1536, height: 864 }
export const ESCALA = 1.25
export const FPS = 30
