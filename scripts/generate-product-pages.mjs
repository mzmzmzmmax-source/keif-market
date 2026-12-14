import fs from 'node:fs/promises';
import path from 'node:path';

const SUPABASE_URL = 'https://vtderzmdfobjrgbzrwmm.supabase.co';
const SUPABASE_KEY = 'sb_publishable_fv1LNGMoRSXVo0NbvljCMQ_Ih9h80QI';
const SITE = 'https://kif-market.ir';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, function (ch) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
  });
}
function plain(value) { return String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
async function api(table, params) {
  const url = new URL(SUPABASE_URL + '/rest/v1/' + table);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY } });
  if (!response.ok) throw new Error('Supabase ' + table + ': HTTP ' + response.status + ' ' + (await response.text()).slice(0, 500));
  return response.json();
}
function productHtml(p, images, variants) {
  const name = esc(p.name);
  const description = plain(p.description) || 'انتخابی از کیف مارکت';
  const descriptionHtml = esc(description);
  const price = Number(p.price) || 0;
  const priceRial = Math.round(price * 10);
  const colors = variants.filter(v => v.is_active && v.colors && v.colors.is_active).map(v => ({ name: v.colors.name, stock: Number(v.stock) || 0 }));
  const dimensions = [
    ['طول', p.length_cm], ['عرض', p.width_cm], ['ارتفاع', p.height_cm]
  ].filter(([, value]) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) > 0)
   .map(([label, value]) => '<span class="dimension">' + label + ': ' + Number(value).toLocaleString('fa-IR', { maximumFractionDigits: 2 }) + ' سانتی‌متر</span>').join('');
  const stockQuantity = colors.reduce((sum, v) => sum + v.stock, 0);
  const available = stockQuantity > 0;
  const stockLabel = available ? 'موجود' : 'ناموجود';
  const availability = available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const mainImage = (images.find(x => x.is_primary) || images[0] || {}).image_url || p.image_url || '';
  const gallery = images.length ? images : (mainImage ? [{ image_url: mainImage }] : []);
  const imageTags = gallery.map((im, i) => '<img src="' + esc(im.image_url) + '" alt="' + name + ' - تصویر ' + (i + 1) + '" loading="' + (i ? 'lazy' : 'eager') + '" decoding="async"' + (i === 0 ? ' fetchpriority="high"' : ' fetchpriority="low"') + '>').join('');
  const colorText = colors.length ? colors.map(v => esc(v.name) + (v.stock > 0 ? ' (' + v.stock.toLocaleString('fa-IR') + ' عدد موجود)' : ' (ناموجود)')).join('، ') : 'در حال حاضر رنگ فعالی برای سفارش آنلاین ثبت نشده است.';
  const url = SITE + '/product/' + p.id + '/';
  const jsonLd = { '@context': 'https://schema.org', '@type': 'Product', name: plain(p.name), description, image: gallery.map(x => x.image_url).filter(Boolean), sku: String(p.id), brand: { '@type': 'Brand', name: 'KIF MARKET' }, offers: { '@type': 'Offer', url, priceCurrency: 'IRR', price: String(priceRial), availability, inventoryLevel: { '@type': 'QuantitativeValue', value: stockQuantity }, itemCondition: 'https://schema.org/NewCondition' } };
  const jsonText = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  return '<!doctype html>\n<html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f5efe5">' +
    '<link rel="preconnect" href="https://vtderzmdfobjrgbzrwmm.supabase.co" crossorigin><link rel="dns-prefetch" href="//vtderzmdfobjrgbzrwmm.supabase.co">' +
    '<title>' + name + ' | خرید از کیف مارکت</title><meta name="description" content="' + descriptionHtml.slice(0, 300) + '"><link rel="canonical" href="' + url + '">' +
    '<meta name="product_id" content="' + esc(p.id) + '"><meta name="product_name" content="' + esc(plain(p.name)) + '"><meta name="product_price" content="' + price + '"><meta name="availability" content="' + (available ? 'instock' : 'outofstock') + '">' +
    '<meta property="og:type" content="product"><meta property="og:site_name" content="KIF MARKET"><meta property="og:title" content="' + name + ' | کیف مارکت"><meta property="og:description" content="' + descriptionHtml.slice(0, 300) + '"><meta property="og:url" content="' + url + '">' +
    (mainImage ? '<meta property="og:image" content="' + esc(mainImage) + '">' : '') + '<script type="application/ld+json">' + jsonText + '</script>' +
    '<style>*{box-sizing:border-box}body{margin:0;background:#f7f2e9;color:#30251e;font-family:Tahoma,Arial,sans-serif;line-height:2}.wrap{max-width:980px;margin:36px auto;padding:24px}.card{background:#fffdf9;border:1px solid #e9dfd2;border-radius:22px;padding:24px}.brand{color:#79543c;font-weight:bold;letter-spacing:1px}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:20px 0}.gallery img{width:100%;height:260px;object-fit:contain;background:#f1e6d6;border-radius:14px}.price{font-size:23px;font-weight:bold;color:#79543c}.dimension{display:inline-block;margin:0 0 8px 8px;padding:6px 12px;border:1px solid #e9dfd2;border-radius:12px;background:#fff;color:#79543c;font-size:13px}.muted{color:#8c7d70}.button{display:inline-block;background:linear-gradient(135deg,#947052,#563a2b);color:#fffaf1;text-decoration:none;padding:11px 22px;border-radius:12px;margin-top:18px}@media(max-width:600px){.wrap{margin:10px auto;padding:10px}.card{padding:16px}.gallery img{height:220px}}</style></head><body><main class="wrap"><article class="card">' +
    '<a class="brand" href="' + SITE + '/">KIF MARKET</a><h1>' + name + '</h1><p>' + descriptionHtml + '</p>' +
    (gallery.length ? '<div class="gallery">' + imageTags + '</div>' : '') +
    (dimensions ? '<div class="dimensions-list"><strong>ابعاد محصول:</strong><div>' + dimensions + '</div></div>' : '') +
    '<p class="price">' + price.toLocaleString('fa-IR') + ' تومان</p><p><strong>وضعیت:</strong> ' + stockLabel + (available ? ' · موجودی کل: ' + stockQuantity.toLocaleString('fa-IR') + ' عدد' : '') + '</p><p><strong>موجودی رنگ‌ها:</strong> ' + colorText + '</p>' +
    '<p class="muted">هزینه ارسال به‌صورت پس‌کرایه دریافت می‌شود.</p><a class="button" href="' + SITE + '/?product=' + p.id + '">مشاهده و سفارش در فروشگاه</a></article></main></body></html>\n';
}

const products = await api('products', { select: 'id,name,description,price,stock,image_url,category_id,is_active,created_at,length_cm,width_cm,height_cm', is_active: 'eq.true', order: 'id.asc', limit: '500' });
const activeProducts = products.filter(p => p.is_active && Number(p.price) > 0);
if (!activeProducts.length) throw new Error('هیچ محصول فعالی برای ساخت صفحات پیدا نشد؛ برای جلوگیری از پاک شدن sitemap عملیات متوقف شد.');
const ids = activeProducts.map(p => p.id).join(',');
const [images, variants] = await Promise.all([
  api('product_images', { select: 'id,product_id,image_url,sort_order,is_primary', product_id: 'in.(' + ids + ')', order: 'product_id.asc, is_primary.desc, sort_order.asc' }),
  api('product_variants', { select: 'id,product_id,stock,is_active,colors(name,is_active)', product_id: 'in.(' + ids + ')', is_active: 'eq.true' })
]);
const outputRoot = 'product';
await fs.mkdir(outputRoot, { recursive: true });
const keep = new Set();
for (const p of activeProducts) {
  const dir = path.join(outputRoot, String(p.id));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'index.html'), productHtml(p, images.filter(x => Number(x.product_id) === Number(p.id)), variants.filter(x => Number(x.product_id) === Number(p.id))), 'utf8');
  keep.add(String(p.id));
}
for (const entry of await fs.readdir(outputRoot, { withFileTypes: true })) {
  if (entry.isDirectory() && /^\\d+$/.test(entry.name) && !keep.has(entry.name)) await fs.rm(path.join(outputRoot, entry.name), { recursive: true, force: true });
}
const staticPaths = ['/', '/about.html', '/contact.html', '/terms.html', '/privacy.html', '/shipping.html', '/returns.html'];
const urls = staticPaths.map(p => '<url><loc>' + SITE + p + '</loc></url>').concat(activeProducts.map(p => '<url><loc>' + SITE + '/product/' + p.id + '/</loc></url>'));
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n';
await fs.writeFile('sitemap.xml', sitemap, 'utf8');
console.log('Generated ' + activeProducts.length + ' active product pages with current price and variant stock.');