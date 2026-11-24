/* Injetado em toda página gravada: cursor visível, selo "Passo X de Y" e o
   diagrama animado. O navegador sem tela não desenha cursor nenhum. */
;(() => {
  const LATAO = '#C9A227'
  const montar = () => {
    if (location.protocol === 'file:' || document.getElementById('__aula-cursor')) return
    const css = document.createElement('style')
    css.textContent = `
      #__aula-cursor{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
        background:rgba(244,196,48,.85);box-shadow:0 0 0 2px rgba(255,255,255,.55),0 2px 8px rgba(0,0,0,.35);
        pointer-events:none;z-index:2147483647;transition:transform .12s ease}
      #__aula-cursor.clique{transform:scale(.72)}
      .__aula-onda{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
        border:2px solid rgba(244,196,48,.9);pointer-events:none;z-index:2147483646;animation:__aula-onda .5s ease-out forwards}
      @keyframes __aula-onda{to{transform:scale(2.6);opacity:0}}
      #__aula-selo{position:fixed;right:28px;bottom:28px;z-index:2147483645;display:none;align-items:center;gap:10px;
        padding:9px 20px;border-radius:999px;border:2px solid ${LATAO};background:rgba(12,20,30,.88);color:#fff;
        font:700 19px/1 Inter,system-ui,sans-serif;letter-spacing:.01em;pointer-events:none}
      #__aula-selo::before{content:"";width:10px;height:10px;border-radius:50%;background:${LATAO}}
      #__aula-diagrama{position:fixed;inset:0;z-index:2147483640;background:rgba(9,16,23,.94);display:flex;flex-direction:column;
        align-items:center;justify-content:center;gap:28px;font-family:Inter,system-ui,sans-serif;color:#F8FAFC;
        animation:__aula-entra .5s ease both}
      #__aula-diagrama h2{font-size:30px;font-weight:700;margin:0}
      #__aula-diagrama .trilha{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:10px 6px;max-width:1300px}
      #__aula-diagrama .no{padding:12px 18px;border-radius:12px;border:1.5px solid #2f4256;background:#16232f;font-size:17px;
        font-weight:600;opacity:0;animation:__aula-no .45s ease forwards}
      #__aula-diagrama .no b{display:block;color:${LATAO};font-size:12px;letter-spacing:.14em;margin-bottom:4px}
      #__aula-diagrama .seta{color:${LATAO};font-size:22px;opacity:0;animation:__aula-no .3s ease forwards}
      @keyframes __aula-no{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
      @keyframes __aula-entra{from{opacity:0}to{opacity:1}}
    `
    document.documentElement.appendChild(css)
    const cursor = document.createElement('div')
    cursor.id = '__aula-cursor'
    const selo = document.createElement('div')
    selo.id = '__aula-selo'
    document.documentElement.append(cursor, selo)
    const pos = JSON.parse(sessionStorage.getItem('__aula-pos') || 'null') || [innerWidth / 2, innerHeight / 2]
    cursor.style.left = pos[0] + 'px'
    cursor.style.top = pos[1] + 'px'
    addEventListener('mousemove', (e) => {
      cursor.style.left = e.clientX + 'px'
      cursor.style.top = e.clientY + 'px'
      sessionStorage.setItem('__aula-pos', JSON.stringify([e.clientX, e.clientY]))
    }, true)
    addEventListener('mousedown', (e) => {
      cursor.classList.add('clique')
      const onda = document.createElement('div')
      onda.className = '__aula-onda'
      onda.style.left = e.clientX + 'px'
      onda.style.top = e.clientY + 'px'
      document.documentElement.appendChild(onda)
      setTimeout(() => onda.remove(), 600)
    }, true)
    addEventListener('mouseup', () => cursor.classList.remove('clique'), true)
    window.__aulaSelo(sessionStorage.getItem('__aula-selo') || '')
  }

  window.__aulaSelo = (texto) => {
    sessionStorage.setItem('__aula-selo', texto)
    const selo = document.getElementById('__aula-selo')
    if (!selo) return
    selo.textContent = texto
    selo.style.display = texto ? 'flex' : 'none'
  }

  window.__aulaDiagrama = (titulo, nos, segundos) => {
    document.getElementById('__aula-diagrama')?.remove()
    if (!nos) return
    const passo = segundos / nos.length
    const el = document.createElement('div')
    el.id = '__aula-diagrama'
    const h = document.createElement('h2')
    h.textContent = titulo
    const trilha = document.createElement('div')
    trilha.className = 'trilha'
    nos.forEach(([rotulo, nome], i) => {
      if (i > 0) {
        const s = document.createElement('span')
        s.className = 'seta'
        s.textContent = '→'
        s.style.animationDelay = `${i * passo - 0.15}s`
        trilha.appendChild(s)
      }
      const n = document.createElement('div')
      n.className = 'no'
      n.style.animationDelay = `${i * passo}s`
      const b = document.createElement('b')
      b.textContent = rotulo
      n.append(b, nome)
      trilha.appendChild(n)
    })
    el.append(h, trilha)
    document.documentElement.appendChild(el)
  }

  /* Esconde o item que contém um nome proibido: a linha da tabela, o cartão
     arrastável, ou o primeiro ancestral que tem irmãos do mesmo tipo (um item
     de lista). Roda de novo a cada mudança na página. */
  const proibidos = window.__aulaOcultar || []
  const itemDe = (el) => {
    const linha = el.closest('tr, [role="row"], [data-rfd-draggable-id], li, [role="option"]')
    if (linha) return linha
    const SO_TEXTO = /^(P|SPAN|STRONG|B|EM|SMALL|LABEL|H[1-6])$/
    for (let a = el; a && a.parentElement && a !== document.body; a = a.parentElement) {
      if (SO_TEXTO.test(a.tagName)) continue
      const irmaos = [...a.parentElement.children].filter((c) => c.tagName === a.tagName)
      if (irmaos.length >= 2) return a
    }
    return el
  }
  const ocultar = () => {
    if (!proibidos.length || !document.body) return
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (proibidos.some((p) => n.nodeValue.includes(p)) && n.parentElement) {
        const alvo = itemDe(n.parentElement)
        if (alvo.style.display !== 'none') alvo.style.display = 'none'
      }
    }
  }
  let agendado = false
  new MutationObserver(() => {
    if (agendado) return
    agendado = true
    requestAnimationFrame(() => { agendado = false; ocultar() })
  }).observe(document, { childList: true, subtree: true, characterData: true })

  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', montar)
  else montar()
})()
