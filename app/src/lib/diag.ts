// 布局诊断：出问题时让用户复制这段信息，方便远程判断内核支持与关键元素尺寸
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 继续走兜底 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function buildLayoutDiagnostics(): string {
  const rect = (sel: string) => {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return 'null'
    const r = el.getBoundingClientRect()
    return `${Math.round(r.width)}x${Math.round(r.height)}@(${Math.round(r.x)},${Math.round(r.y)})`
  }
  const cs = (sel: string, prop: string) => {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return '-'
    return getComputedStyle(el).getPropertyValue(prop) || '-'
  }
  const supports = (p: string, v: string) => {
    try {
      return String(CSS.supports(p, v))
    } catch {
      return 'n/a'
    }
  }
  return [
    'readbook 布局诊断',
    `时间: ${new Date().toISOString()}`,
    `viewport: ${window.innerWidth}x${window.innerHeight} dpr=${window.devicePixelRatio}`,
    `UA: ${navigator.userAgent}`,
    `CSS: grid=${supports('display', 'grid')} gap=${supports('gap', '1px')} aspect-ratio=${supports('aspect-ratio', '1/1')} inset=${supports('inset', '0')} dvh=${supports('height', '100dvh')} clamp=${supports('width', 'clamp(1px,2px,3px)')}`,
    `books=${document.querySelectorAll('.book-card').length} pending=${document.querySelectorAll('.book-pending').length}`,
    `rect page=${rect('.page')} head=${rect('.home-head')} wall=${rect('.cover-wall')} grid=${rect('.book-grid')} foot=${rect('.shelf-foot')}`,
    `rect card=${rect('.book-card')} wrap=${rect('.book-cover-wrap')} cover=${rect('.cover')} img=${rect('.cover img')}`,
    `grid: display=${cs('.book-grid', 'display')} cols=${cs('.book-grid', 'grid-template-columns')} gap=${cs('.book-grid', 'gap')} justify-items=${cs('.book-grid', 'justify-items')}`,
    `card: width=${cs('.book-card', 'width')} justify-self=${cs('.book-card', 'justify-self')} display=${cs('.book-card', 'display')}`,
    `wrap: width=${cs('.book-cover-wrap', 'width')} display=${cs('.book-cover-wrap', 'display')}`,
    `cover: width=${cs('.cover', 'width')} height=${cs('.cover', 'height')} padding-top=${cs('.cover', 'padding-top')} display=${cs('.cover', 'display')}`,
  ].join('\n')
}
