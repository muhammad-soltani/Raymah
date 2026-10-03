import MarkdownIt from 'markdown-it'

/**
 * Markdown → HTML for admin-written articles and pages, rendered once at save time.
 * Safe by construction: raw HTML is disabled (escaped), and markdown-it's link validator
 * rejects javascript:/vbscript:/file:/data: URLs.
 */
const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false })

// The page already has an <h1> (the title): a Markdown "#" becomes <h2>. Other levels are kept
// so "## Section" stays <h2> and the outline never skips a level.
md.core.ruler.push('no_h1', (state) => {
  for (const token of state.tokens) {
    if ((token.type === 'heading_open' || token.type === 'heading_close') && token.tag === 'h1') token.tag = 'h2'
  }
})

const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = String(tokens[idx]!.attrGet('href') ?? '')
  if (/^https?:\/\//i.test(href)) {
    tokens[idx]!.attrSet('target', '_blank')
    tokens[idx]!.attrSet('rel', 'noopener noreferrer')
  }
  return defaultLinkOpen(tokens, idx, options, env, self)
}

const defaultImage = md.renderer.rules.image!
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  tokens[idx]!.attrSet('loading', 'lazy')
  tokens[idx]!.attrSet('decoding', 'async')
  return defaultImage(tokens, idx, options, env, self)
}

export function renderMarkdown(source: string): string {
  return md.render(source)
}

/** Rough reading time for Persian text (~180 words per minute). */
export function readingMinutes(source: string): number {
  const words = source.replace(/[#*_>`![\]()-]/g, ' ').split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 180))
}

/** Plain-text excerpt from Markdown, for posts without a written excerpt. */
export function plainExcerpt(source: string, max = 220): string {
  const text = source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_>`~-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text
}
