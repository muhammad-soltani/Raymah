#!/usr/bin/env node
/**
 * Loads (or removes) demo catalog data through the running app's admin API, so it works
 * the same against `pnpm dev` and Docker (images land in whichever storage the app uses).
 *
 *   pnpm demo:load      # categories, attributes, generated images and ~10 products
 *   pnpm demo:remove    # deletes everything the loader created
 *
 * Needs NUXT_DATABASE_URL (to create a short-lived admin session) and the app running at APP_URL.
 * Demo products are tagged «نمونه».
 */
import { createHash, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import postgres from 'postgres'
import sharp from 'sharp'

if (existsSync('.env')) process.loadEnvFile('.env')
const APP_URL = process.env.APP_URL ?? process.env.NUXT_PUBLIC_APP_URL ?? 'http://localhost:8200'
const DATABASE_URL = process.env.NUXT_DATABASE_URL
if (!DATABASE_URL) throw new Error('NUXT_DATABASE_URL is not set')

const DEMO_TAG = 'نمونه'
const DEMO_PHONE = '09000000000' // not a real number; the user exists only while the script runs
const remove = process.argv.includes('--remove')

const sql = postgres(DATABASE_URL, { max: 1, onnotice: () => {} })

// ---------- temporary admin session ----------
async function withAdminSession(fn) {
  const token = randomBytes(32).toString('base64url')
  const [user] = await sql`insert into users (phone, phone_verified_at, first_name) values (${DEMO_PHONE}, now(), 'Demo loader')
    on conflict (phone) do update set status = 'active' returning id`
  await sql`insert into user_roles (user_id, role_id) select ${user.id}, id from roles where key = 'admin' on conflict do nothing`
  await sql`insert into sessions (id, user_id, expires_at) values (${createHash('sha256').update(token).digest('hex')}, ${user.id}, now() + interval '10 minutes')`
  try {
    return await fn(`sid=${token}`)
  } finally {
    await sql`delete from users where id = ${user.id}`
  }
}

function client(cookie) {
  return async function api(method, path, body) {
    const isForm = body instanceof FormData
    const res = await fetch(new URL(path, APP_URL), {
      method,
      headers: { cookie, origin: APP_URL, ...(isForm || body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json.error ?? json)}`)
    return json.data
  }
}

// ---------- generated product photos (soft fabric-like illustrations) ----------
function productSvg({ bg, fabric, accent, shape }) {
  const shapes = {
    tote: `<path d="M190 300 h420 l-30 380 h-360 z" fill="${fabric}"/>
           <path d="M290 300 q0 -150 110 -150 q110 0 110 150" fill="none" stroke="${accent}" stroke-width="26" stroke-linecap="round"/>
           <path d="M215 330 h370 l-27 325 h-316 z" fill="none" stroke="${accent}" stroke-width="5" stroke-dasharray="14 12"/>`,
    backpack: `<rect x="240" y="220" width="320" height="440" rx="90" fill="${fabric}"/>
           <rect x="290" y="430" width="220" height="170" rx="40" fill="${accent}" opacity=".85"/>
           <path d="M330 220 q0 -90 70 -90 q70 0 70 90" fill="none" stroke="${accent}" stroke-width="22"/>
           <rect x="262" y="242" width="276" height="396" rx="72" fill="none" stroke="${accent}" stroke-width="5" stroke-dasharray="14 12"/>`,
    box: `<rect x="200" y="330" width="400" height="300" rx="28" fill="${fabric}"/>
           <rect x="185" y="285" width="430" height="80" rx="24" fill="${accent}"/>
           <path d="M230 325 h340" stroke="${bg}" stroke-width="6" stroke-dasharray="16 10"/>
           <rect x="222" y="385" width="356" height="222" rx="18" fill="none" stroke="${accent}" stroke-width="5" stroke-dasharray="14 12"/>`,
    pouch: `<path d="M210 330 q190 -60 380 0 v240 q0 70 -70 70 h-240 q-70 0 -70 -70 z" fill="${fabric}"/>
           <path d="M230 345 q170 -50 340 0" fill="none" stroke="${accent}" stroke-width="10" stroke-dasharray="4 10" stroke-linecap="round"/>
           <circle cx="590" cy="335" r="20" fill="${accent}"/>`,
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset="1" stop-color="${bg}" stop-opacity="0"/></radialGradient></defs>
    <rect width="800" height="800" fill="${bg}"/><rect width="800" height="800" fill="url(#g)"/>
    <ellipse cx="400" cy="700" rx="250" ry="26" fill="#000" opacity=".07"/>
    ${shapes[shape]}
  </svg>`)
}

const palettes = [
  { bg: '#f6e3e3', fabric: '#c97b84', accent: '#7a4b55' },
  { bg: '#e8eef0', fabric: '#6f8fa3', accent: '#3d5566' },
  { bg: '#f2ece0', fabric: '#c9b38c', accent: '#7d6a48' },
  { bg: '#e7efe6', fabric: '#86a487', accent: '#4c6a4d' },
  { bg: '#f3e6ef', fabric: '#b48aa6', accent: '#6e4a63' },
]

async function uploadImage(api, name, shape, palette) {
  const png = await sharp(productSvg({ ...palette, shape })).jpeg({ quality: 88 }).toBuffer()
  const form = new FormData()
  form.append('file', new Blob([png], { type: 'image/jpeg' }), `${name}.jpg`)
  const [result] = await api('POST', '/api/v1/admin/media', form)
  if (!result.ok) throw new Error(result.error)
  await api('PATCH', `/api/v1/admin/media/${result.media.id}`, { alt: name })
  return result.media.id
}

// ---------- demo catalog ----------
const CATEGORIES = [
  { slug: 'demo-bags', name: 'کیف دستی', shape: 'tote', description: 'کیف‌های پارچه‌ای دست‌دوز برای هر روز.' },
  { slug: 'demo-backpacks', name: 'کوله‌پشتی', shape: 'backpack', description: 'کوله‌های سبک و جادار، دوخته‌شده با دقت.' },
  { slug: 'demo-boxes', name: 'جعبه پارچه‌ای', shape: 'box', description: 'جعبه‌های زیپ‌دار برای نظم و هدیه.' },
  { slug: 'demo-accessories', name: 'اکسسوری', shape: 'pouch', description: 'کیف پول، جامدادی و لوازم کوچک.' },
]

const ATTRIBUTES = [
  { slug: 'demo-color', name: 'رنگ', values: [['صورتی', '#c97b84'], ['آبی', '#6f8fa3'], ['کرم', '#c9b38c'], ['سبز', '#86a487']] },
  { slug: 'demo-size', name: 'اندازه', values: [['کوچک'], ['متوسط'], ['بزرگ']] },
  { slug: 'demo-material', name: 'جنس پارچه', values: [['کتان'], ['کرباس'], ['مخمل']] },
]

const PRODUCTS = [
  { cat: 0, name: 'کیف دستی کتان گلدار', short: 'کیف سبک روزمره با آستر داخلی و جیب زیپ‌دار.', colors: ['صورتی', 'آبی', 'کرم'], price: 1_850_000, discount: 1_590_000, material: 'کتان' },
  { cat: 0, name: 'کیف شانه‌ای کرباس', short: 'بند بلند قابل تنظیم و دوخت دوبل برای دوام بیشتر.', colors: ['کرم', 'سبز'], price: 2_200_000, material: 'کرباس' },
  { cat: 0, name: 'کیف خرید تاشو', short: 'تا می‌شود و در کیف دستی جا می‌گیرد.', price: 690_000, stock: 0, material: 'کتان' },
  { cat: 1, name: 'کوله‌پشتی سفارشی ماه', short: 'کوله جادار با جای لپ‌تاپ و گلدوزی دلخواه.', colors: ['آبی', 'صورتی'], sizes: ['متوسط', 'بزرگ'], price: 3_400_000, material: 'کرباس' },
  { cat: 1, name: 'کوله کودک ستاره', short: 'کوله سبک و رنگی برای مهدکودک.', colors: ['صورتی', 'سبز'], price: 1_450_000, material: 'کتان' },
  { cat: 2, name: 'جعبه زیپ‌دار پارچه‌ای', short: 'برای نظم کمد، لوازم آرایش یا هدیه.', sizes: ['کوچک', 'متوسط', 'بزرگ'], price: 780_000, material: 'مخمل' },
  { cat: 2, name: 'جعبه هدیه مخمل', short: 'جعبه نرم و شیک برای هدیه‌های کوچک.', price: 950_000, discount: 820_000, material: 'مخمل' },
  { cat: 3, name: 'کیف پول زیپی', short: 'جای کارت و پول خرد، کوچک و جمع‌وجور.', colors: ['صورتی', 'کرم', 'سبز'], price: 420_000, material: 'کتان' },
  { cat: 3, name: 'جامدادی دوطبقه', short: 'دو زیپ جدا برای مداد و لوازم تحریر.', price: 520_000, material: 'کرباس' },
  { cat: 3, name: 'کیف لوازم آرایش', short: 'آستر ضدآب و قابل شست‌وشو.', colors: ['آبی', 'صورتی'], price: 640_000, material: 'کتان' },
]

const BLOG_CATEGORY = { slug: 'demo-blog', name: 'راهنما و نگهداری' }
const POSTS = [
  {
    title: 'چطور کیف پارچه‌ای را بشوییم؟',
    shape: 'tote',
    excerpt: 'چند نکته ساده تا کیف دست‌دوزتان سال‌ها مثل روز اول بماند.',
    content: `## قبل از شست‌وشو

برچسب داخل کیف را نگاه کنید. بیشتر کیف‌های **کتان** و **کرباس** را می‌توان با دست شست.

## مراحل

1. کیف را در آب سرد با کمی صابون ملایم بخیسانید.
2. لکه‌ها را با برس نرم، آرام بشویید.
3. بدون چلاندن، در سایه خشک کنید.

> هرگز کیف‌های دست‌دوز را در خشک‌کن نگذارید.

سؤالی دارید؟ از صفحه [تماس با ما](/contact) بپرسید.`,
  },
  {
    title: 'داستان دوخت یک کوله سفارشی',
    shape: 'backpack',
    excerpt: 'از انتخاب پارچه تا آخرین کوک؛ پشت صحنه ساخت یک کوله‌پشتی دست‌دوز.',
    content: `هر کوله سفارشی با یک گفت‌وگو شروع می‌شود: چه چیزهایی داخلش می‌گذارید؟ چه رنگی دوست دارید؟

## انتخاب پارچه

برای کوله‌ها معمولاً **کرباس** را انتخاب می‌کنیم؛ محکم است و با گذشت زمان زیباتر می‌شود.

## دوخت

- برش الگو
- دوخت جیب‌ها و آستر
- گلدوزی دلخواه
- دوخت نهایی و کنترل کیفیت

اگر شما هم کوله‌ای مخصوص خودتان می‌خواهید، [سفارش اختصاصی](/contact) ثبت کنید.`,
  },
]

async function load(api) {
  console.log(`Loading demo data into ${APP_URL} …`)

  // attributes
  const existingAttrs = await api('GET', '/api/v1/admin/attributes')
  const attr = {}
  for (const a of ATTRIBUTES) {
    let row = existingAttrs.find(x => x.slug === a.slug)
    if (!row) {
      await api('POST', '/api/v1/admin/attributes', { name: a.name, slug: a.slug, isFilterable: true, values: a.values.map(([value, colorHex]) => ({ value, colorHex: colorHex ?? null })) })
      row = (await api('GET', '/api/v1/admin/attributes')).find(x => x.slug === a.slug)
    }
    attr[a.slug] = Object.fromEntries(row.values.map(v => [v.value, v.id]))
  }

  // categories with images
  const existingCats = await api('GET', '/api/v1/admin/categories')
  const catIds = []
  for (const [i, c] of CATEGORIES.entries()) {
    let row = existingCats.find(x => x.slug === c.slug)
    if (!row) {
      const imageId = await uploadImage(api, c.name, c.shape, palettes[i % palettes.length])
      row = await api('POST', '/api/v1/admin/categories', { name: c.name, slug: c.slug, description: c.description, imageId, isPublished: true })
    }
    catIds.push(row.id)
  }

  // products
  const existing = await api('GET', `/api/v1/admin/products?q=${encodeURIComponent(DEMO_TAG)}&perPage=100`)
  for (const [i, p] of PRODUCTS.entries()) {
    if (existing.some(x => x.name === p.name)) continue
    const shape = CATEGORIES[p.cat].shape
    const images = []
    for (let k = 0; k < 2; k++) {
      images.push({ mediaId: await uploadImage(api, `${p.name} ${k + 1}`, shape, palettes[(i + k) % palettes.length]), alt: p.name })
    }

    const combos = (p.colors ?? [null]).flatMap(color => (p.sizes ?? [null]).map(size => [color, size]))
    const variants = combos.map(([color, size], k) => ({
      price: p.price * 10 + (size === 'بزرگ' ? 3_000_000 : size === 'کوچک' ? -1_000_000 : 0),
      discountPrice: p.discount ? p.discount * 10 : null,
      stock: p.stock ?? (k % 4 === 3 ? 0 : 2 + ((i + k) % 6)),
      attributeValueIds: [color && attr['demo-color'][color], size && attr['demo-size'][size]].filter(Boolean),
    }))

    await api('POST', '/api/v1/admin/products', {
      name: p.name,
      shortDescription: p.short,
      description: `${p.short}\n\nاین محصول به‌صورت کاملاً دستی و با حوصله دوخته می‌شود؛ ممکن است جزئیات هر نمونه کمی متفاوت باشد — و همین، آن را منحصربه‌فرد می‌کند.\n\nنگهداری: شست‌وشو با دست در آب سرد.`,
      status: 'published',
      categoryId: catIds[p.cat],
      tags: [DEMO_TAG, 'دست‌دوز'],
      attributeValueIds: [attr['demo-material'][p.material]],
      images,
      variants,
    })
    console.log(`  + ${p.name}`)
  }

  // blog
  let blogCat = (await api('GET', '/api/v1/admin/blog/categories')).find(c => c.slug === BLOG_CATEGORY.slug)
  if (!blogCat) blogCat = await api('POST', '/api/v1/admin/blog/categories', BLOG_CATEGORY)
  const existingPosts = await api('GET', '/api/v1/admin/blog/posts?perPage=100')
  for (const [i, post] of POSTS.entries()) {
    if (existingPosts.some(x => x.title === post.title)) continue
    const coverImageId = await uploadImage(api, post.title, post.shape, palettes[(i + 2) % palettes.length])
    await api('POST', '/api/v1/admin/blog/posts', { title: post.title, excerpt: post.excerpt, content: post.content, coverImageId, categoryId: blogCat.id, tags: [DEMO_TAG], status: 'published' })
    console.log(`  + blog: ${post.title}`)
  }
  console.log('Done.')
}

async function unload(api) {
  console.log(`Removing demo data from ${APP_URL} …`)
  const products = await api('GET', `/api/v1/admin/products?q=${encodeURIComponent(DEMO_TAG)}&perPage=100`)
  for (const p of products) await api('DELETE', `/api/v1/admin/products/${p.id}`)
  console.log(`  - ${products.length} products`)

  const posts = (await api('GET', '/api/v1/admin/blog/posts?perPage=100')).filter(x => POSTS.some(p => p.title === x.title))
  for (const post of posts) await api('DELETE', `/api/v1/admin/blog/posts/${post.id}`)
  const blogCats = (await api('GET', '/api/v1/admin/blog/categories')).filter(c => c.slug === BLOG_CATEGORY.slug)
  for (const c of blogCats) await api('DELETE', `/api/v1/admin/blog/categories/${c.id}`)
  console.log(`  - ${posts.length} blog posts`)

  const cats = (await api('GET', '/api/v1/admin/categories')).filter(c => c.slug.startsWith('demo-'))
  for (const c of cats) await api('DELETE', `/api/v1/admin/categories/${c.id}`)
  const attrs = (await api('GET', '/api/v1/admin/attributes')).filter(a => a.slug.startsWith('demo-'))
  for (const a of attrs) await api('DELETE', `/api/v1/admin/attributes/${a.id}`)

  // Generated images are named after demo products/categories and are now unused.
  const names = new Set([...PRODUCTS.flatMap(p => [`${p.name} 1`, `${p.name} 2`]), ...CATEGORIES.map(c => c.name), ...POSTS.map(p => p.title)])
  let removed = 0
  for (let page = 1; ; page++) {
    const media = await api('GET', `/api/v1/admin/media?perPage=100&page=${page}`)
    for (const m of media) {
      if (names.has(m.alt) && m.usageCount === 0) {
        await api('DELETE', `/api/v1/admin/media/${m.id}`)
        removed++
      }
    }
    if (media.length < 100) break
  }
  console.log(`  - ${cats.length} categories, ${attrs.length} attributes, ${removed} images`)
  console.log('Done.')
}

try {
  await withAdminSession(cookie => (remove ? unload : load)(client(cookie)))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await sql.end()
}
