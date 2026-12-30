import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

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
async function optimizeImage(imageUrl, productId) {
  // Preserve the original Supabase image URLs; do not rewrite them to local WebP assets.
  return imageUrl;
  if (!imageUrl) return imageUrl;
  const parsed = new URL(imageUrl);
  const baseName = path.basename(parsed.pathname).replace(/\\.[^.]+$/, '') || 'image';
  const relativePath = path.join('product-assets', String(productId), baseName + '.webp');
  const absolutePath = path.resolve(relativePath);
  const publicUrl = SITE + '/' + relativePath.split(path.sep).join('/');
  try {
    await fs.access(absolutePath);
    return publicUrl;
  } catch {}
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error('Image download failed: HTTP ' + response.status);
  const input = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await sharp(input).rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 })
    .toFile(absolutePath);
  return publicUrl;
}
function productHtml(p, images, variants) {
  const name = esc(p.name);
  const description = plain(p.description) || 'انتخابی از کیف مارکت';
  const descriptionHtml = esc(description);
  const price = Number(p.price) || 0;
  const priceRial = Math.round(price * 10);
  const colors = variants.filter(v => v.is_active && v.colors && v.colors.is_active)
    .map(v => ({ id: Number(v.id), name: v.colors.name, hex: v.colors.hex_code || '#d8c6ad', stock: Number(v.stock) || 0 }));
  const dimensions = [
    ['طول', p.length_cm], ['عرض', p.width_cm], ['ارتفاع', p.height_cm]
  ].filter(([, value]) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) > 0)
   .map(([label, value]) => '<div class="dimension"><span>' + label + '</span><strong>' +
     Number(value).toLocaleString('fa-IR', { maximumFractionDigits: 2 }) + ' سانتی‌متر</strong></div>').join('');
  const stockQuantity = colors.reduce((sum, v) => sum + v.stock, 0);
  const available = stockQuantity > 0;
  const availability = available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const mainImage = (images.find(x => x.is_primary) || images[0] || {}).image_url || p.image_url || '';
  const gallery = images.length ? images : (mainImage ? [{ image_url: mainImage }] : []);
  const imageTags = gallery.map((im, i) => '<button class="thumb' + (i === 0 ? ' active' : '') +
    '" type="button" data-image-index="' + i + '" aria-label="نمایش تصویر ' + (i + 1) + '">' +
    '<img src="' + esc(im.image_url) + '" alt="" loading="lazy" fetchpriority="low" decoding="async"></button>').join('');
  const colorTags = colors.length ? colors.map(v =>
    '<button type="button" class="color-option' + (v.stock <= 0 ? ' unavailable' : '') + '" data-variant-id="' + v.id + '"' + (v.stock <= 0 ? ' disabled' : '') + ' aria-pressed="false">' +
    '<span class="swatch" style="--swatch:' + esc(v.hex) + '"></span><span>' + esc(v.name) +
    '</span><small>' + (v.stock > 0 ? v.stock.toLocaleString('fa-IR') + ' عدد موجود' : 'ناموجود') +
    '</small></button>').join('') : '<p class="muted">رنگ فعالی برای سفارش آنلاین ثبت نشده است.</p>';
  const colorText = colors.length ? colors.map(v => esc(v.name) +
    (v.stock > 0 ? ' (' + v.stock.toLocaleString('fa-IR') + ' عدد موجود)' : ' (ناموجود)')).join('، ') : 'رنگ فعالی ثبت نشده است.';
  const url = SITE + '/product/' + p.id + '/';
  const jsonLd = {
    '@context':'https://schema.org','@type':'Product',name:plain(p.name),description,
    image:gallery.map(x=>x.image_url).filter(Boolean),sku:String(p.id),
    brand:{'@type':'Brand',name:'KIF MARKET'},
    offers:{'@type':'Offer',url,priceCurrency:'IRR',price:String(priceRial),
      availability,inventoryLevel:{'@type':'QuantitativeValue',value:stockQuantity},
      itemCondition:'https://schema.org/NewCondition'}
  };
  const jsonText = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  const firstImage = gallery[0] ? esc(gallery[0].image_url) : '';
  return '<!doctype html>\n<html lang="fa" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f5efe5">' +
    '<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png?v=1"><link rel="apple-touch-icon" href="/favicon.png?v=1">' +
    '<link rel="preconnect" href="https://vtderzmdfobjrgbzrwmm.supabase.co" crossorigin>' +
    '<link rel="dns-prefetch" href="//vtderzmdfobjrgbzrwmm.supabase.co">' +
    (firstImage ? '<link rel="preload" as="image" href="' + firstImage + '" fetchpriority="high">' : '') +
    '<title>' + name + ' | خرید از کیف مارکت</title><meta name="description" content="' + descriptionHtml.slice(0,300) + '">' +
    '<link rel="canonical" href="' + url + '"><meta name="product_id" content="' + esc(p.id) + '">' +
    '<meta property="og:type" content="product"><meta property="og:site_name" content="KIF MARKET">' +
    '<meta property="og:title" content="' + name + ' | کیف مارکت"><meta property="og:description" content="' + descriptionHtml.slice(0,300) + '">' +
    '<meta property="og:url" content="' + url + '">' + (firstImage ? '<meta property="og:image" content="' + firstImage + '">' : '') +
    '<script type="application/ld+json">' + jsonText + '</script>' +
    '<style>' +
    '*{box-sizing:border-box}body{margin:0;background:#f7f2e9;color:#33271f;font-family:Vazirmatn,Tahoma,Arial,sans-serif;line-height:1.9}' +
    'a{color:inherit}.site-head{background:#fffdf9;border-bottom:1px solid #eadfce}.head-inner{max-width:1180px;margin:auto;padding:16px 22px;display:flex;align-items:center;justify-content:space-between;gap:14px}' +
    '.brand{font-weight:900;letter-spacing:1.5px;color:#705039;text-decoration:none;font-size:19px}.head-link{font-size:13px;text-decoration:none;color:#71543d}' +
    '.wrap{max-width:1180px;margin:26px auto;padding:0 20px}.crumb{font-size:12px;color:#948577;margin:0 0 16px}.crumb a{text-decoration:none}' +
    '.product-layout{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(320px,.92fr);gap:26px;align-items:start}' +
    '.gallery-card,.info-card,.details-card{background:#fffdf9;border:1px solid #e9dfd2;border-radius:20px;box-shadow:0 8px 26px #49311a08}' +
    '.gallery-card{padding:14px;position:sticky;top:16px}.main-image-wrap{height:510px;background:#f4ecdf;border-radius:15px;display:grid;place-items:center;overflow:hidden}' +
    '.main-image{width:100%;height:100%;object-fit:contain;display:block}.thumbs{display:flex;gap:9px;overflow-x:auto;padding:12px 2px 3px;scrollbar-width:thin}' +
    '.thumb{flex:0 0 76px;width:76px;height:76px;border:1px solid #e5d8c6;border-radius:11px;padding:3px;background:#fff;cursor:pointer;overflow:hidden}.thumb.active{border:2px solid #a47c4d}' +
    '.thumb img{width:100%;height:100%;object-fit:cover;border-radius:7px}.info-card{padding:25px}.eyebrow{font-size:11px;letter-spacing:2px;color:#a27c4f;font-weight:800}' +
    'h1{font-size:27px;line-height:1.7;margin:8px 0 12px;color:#30251e}.description{font-size:14px;color:#76685c;line-height:2.1;margin:0 0 20px}' +
    '.price{font-size:27px;font-weight:900;color:#6d4b32;margin:14px 0 4px}.stock{font-size:12px;color:' + (available ? '#3d8658' : '#b14d43') + ';margin:0 0 17px}' +
    '.section-label{font-size:14px;font-weight:800;margin:20px 0 10px}.colors{display:flex;flex-wrap:wrap;gap:8px}.color-option{display:flex;align-items:center;gap:7px;border:1px solid #e9dfd2;background:#fff;padding:8px 10px;border-radius:12px;font-size:12px}' +
    '.color-option{cursor:pointer;font-family:inherit}.color-option[aria-pressed="true"]{border:2px solid #987552;background:#f7efe3}.color-option small{color:#8e8072;font-size:10px}.color-option.unavailable{opacity:.55}.swatch{width:17px;height:17px;border-radius:50%;border:1px solid #d5c9b9;background:var(--swatch);flex:none}' +
    '.dimensions{display:flex;gap:9px;flex-wrap:wrap}.dimension{min-width:100px;padding:10px 12px;border:1px solid #eadfce;background:#faf5ed;border-radius:12px;display:flex;flex-direction:column;gap:2px}.dimension span{font-size:11px;color:#887968}.dimension strong{font-size:13px;color:#694a32}' +
    '.quantity-control{display:flex;align-items:center;gap:14px;flex-wrap:wrap;border:1px solid #eadfce;background:#faf5ed;border-radius:12px;padding:8px 12px;width:max-content;max-width:100%}.quantity-control button{width:32px;height:32px;border:0;border-radius:9px;background:#eadcc9;color:#65462f;font-size:20px;cursor:pointer}.quantity-control strong{min-width:20px;text-align:center}.quantity-control small{font-size:10px;color:#887968}.buy{display:block;width:100%;text-align:center;text-decoration:none;background:linear-gradient(135deg,#987552,#65462f);color:#fffaf1;border:0;border-radius:13px;padding:13px 18px;font-weight:800;margin-top:22px;box-shadow:0 6px 16px #684a3026;cursor:pointer;font-family:inherit;font-size:14px}' +
    '.buy.disabled{background:#b9afa3;box-shadow:none;pointer-events:none}.shipping-note{font-size:11px;color:#8a7b6d;text-align:center;margin:10px 0 0}' +
    '.details-card{margin-top:20px;padding:22px}.details-card h2{font-size:16px;margin:0 0 10px}.service-row{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.service{padding:12px 9px;border-radius:12px;background:#faf5ed;text-align:center;font-size:12px;color:#70543d}.service b{display:block;font-size:13px;margin-bottom:3px}' +
    '.muted{color:#8a7b6d;font-size:12px}.footer{max-width:1180px;margin:24px auto;padding:16px 20px;color:#938577;font-size:11px;text-align:center}' +
    '@media(max-width:760px){.head-inner{padding:12px 15px}.wrap{margin:15px auto;padding:0 12px}.product-layout{grid-template-columns:1fr;gap:13px}.gallery-card{position:static;padding:9px}.main-image-wrap{height:min(88vw,430px)}.thumb{flex-basis:65px;width:65px;height:65px}.info-card{padding:18px}h1{font-size:22px}.price{font-size:24px}.details-card{padding:17px}.service-row{gap:6px}.service{font-size:10px;padding:10px 5px}.buy{position:sticky;bottom:10px;z-index:5;box-shadow:0 5px 22px #3e2a1c35}}' +
    '</style><script>window.location.replace("/?product=' + Number(p.id) + '");</script></head><body><header class="site-head"><div class="head-inner"><a class="brand" href="' + SITE + '/">KIF MARKET</a><a class="head-link" href="' + SITE + '/">بازگشت به فروشگاه ←</a></div></header>' +
    '<main class="wrap"><p class="crumb"><a href="' + SITE + '/">خانه</a> / کیف زنانه / ' + name + '</p>' +
    '<div class="product-layout"><section class="gallery-card" aria-label="تصاویر محصول">' +
    '<div class="main-image-wrap">' + (firstImage ? '<img class="main-image" id="mainProductImage" src="' + firstImage + '" alt="' + name + '" loading="eager" fetchpriority="high" decoding="async">' : '<span class="muted">تصویری برای این محصول ثبت نشده است.</span>') + '</div>' +
    (imageTags ? '<div class="thumbs" id="productThumbs">' + imageTags + '</div>' : '') +
    '</section><section class="info-card"><span class="eyebrow">KIF MARKET · COLLECTION</span><h1>' + name + '</h1>' +
    '<p class="description">' + descriptionHtml + '</p><div class="price">' + price.toLocaleString('fa-IR') + ' تومان</div>' +
    '<p class="stock">' + (available ? '✓ موجود در فروشگاه · ' + stockQuantity.toLocaleString('fa-IR') + ' عدد' : 'در حال حاضر ناموجود') + '</p>' +
    '<div class="section-label">رنگ‌بندی و موجودی</div><div class="colors" id="productColors">' + colorTags + '</div>' +
    '<div class="section-label">تعداد</div><div class="quantity-control"><button type="button" id="qtyMinus" aria-label="کاهش تعداد">−</button><strong id="productQty">۱</strong><button type="button" id="qtyPlus" aria-label="افزایش تعداد">+</button><small id="stockHint">ابتدا یک رنگ انتخاب کن.</small></div>' +
    (dimensions ? '<div class="section-label">ابعاد محصول</div><div class="dimensions">' + dimensions + '</div>' : '') +
    '<button class="buy' + (available ? '' : ' disabled') + '" id="addAndCheckout" type="button"' + (available ? '' : ' disabled') + '>' + (available ? 'افزودن به سبد و ادامه ثبت سفارش' : 'فعلاً ناموجود') + '</button>' +
    '<p class="shipping-note">هزینه ارسال به‌صورت پس‌کرایه دریافت می‌شود.</p></section></div>' +
    '<section class="details-card"><h2>خرید مطمئن از کیف مارکت</h2><div class="service-row">' +
    '<div class="service"><b>✓ اصالت کالا</b>تضمین اصالت محصول</div><div class="service"><b>ارسال</b>ارسال با پس‌کرایه</div><div class="service"><b>پشتیبانی</b>پاسخ‌گویی به مشتریان</div>' +
    '</div><p class="muted">کد محصول: ' + esc(p.id) + ' · رنگ‌های قابل سفارش: ' + colorText + '</p></section></main>' +
    '<footer class="footer">KIF MARKET · انتخابی اقتصادی و شیک برای هر روز</footer>' +
    '<script>(function(){var quantity=1;var variants=' + JSON.stringify(colors.map(v=>({id:v.id,stock:v.stock}))) + ';var selectedVariant=(variants.find(function(x){return x.stock>0})||{}).id||null;var qty=document.getElementById("productQty");var hint=document.getElementById("stockHint");var add=document.getElementById("addAndCheckout");if(selectedVariant!==null){var initialButton=document.querySelector("[data-variant-id='"+selectedVariant+"']");if(initialButton){initialButton.setAttribute("aria-pressed","true");hint.textContent=variants.find(function(x){return x.id===selectedVariant}).stock.toLocaleString("fa-IR")+" عدد از این رنگ موجود است";}}else{add.disabled=true;hint.textContent="در حال حاضر هیچ رنگی موجود نیست.";}function setQty(n){var v=variants.find(function(x){return x.id===selectedVariant});var max=v?Math.min(99,v.stock):0;quantity=Math.max(1,Math.min(max||1,n));qty.textContent=quantity.toLocaleString("fa-IR");}document.querySelectorAll("[data-image-index]").forEach(function(button){button.addEventListener("click",function(){var image=document.getElementById("mainProductImage");var thumb=button.querySelector("img");if(!image||!thumb)return;image.src=thumb.src;document.querySelectorAll(".thumb").forEach(function(item){item.classList.remove("active")});button.classList.add("active")})});document.querySelectorAll("[data-variant-id]").forEach(function(button){button.addEventListener("click",function(){selectedVariant=Number(button.dataset.variantId);document.querySelectorAll("[data-variant-id]").forEach(function(item){item.setAttribute("aria-pressed",item===button?"true":"false")});var v=variants.find(function(x){return x.id===selectedVariant});quantity=1;setQty(1);hint.textContent=v.stock.toLocaleString("fa-IR")+" عدد از این رنگ موجود است";add.disabled=!v||v.stock<=0;})});document.getElementById("qtyMinus").addEventListener("click",function(){setQty(quantity-1)});document.getElementById("qtyPlus").addEventListener("click",function(){var v=variants.find(function(x){return x.id===selectedVariant});if(v&&quantity>=Math.min(99,v.stock)){hint.textContent="بیشتر از موجودی قابل سفارش نیست";return}setQty(quantity+1)});add.addEventListener("click",function(){var v=variants.find(function(x){return x.id===selectedVariant});if(!v||v.stock<=0){hint.textContent="لطفاً یک رنگ موجود انتخاب کن.";return}try{var cart=JSON.parse(localStorage.getItem("km_cart")||"{}");if(!cart||typeof cart!=="object"||Array.isArray(cart))cart={};var key="v"+v.id;var current=cart[key]&&Number.isInteger(Number(cart[key].quantity))?Number(cart[key].quantity):0;if(current+quantity>99||current+quantity>v.stock){hint.textContent="موجودی کافی برای این تعداد وجود ندارد.";return}cart[key]={product_id:' + Number(p.id) + ',variant_id:v.id,quantity:current+quantity};localStorage.setItem("km_cart",JSON.stringify(cart));window.location.href="' + SITE + '/checkout.html";}catch(error){hint.textContent="ذخیره سبد خرید ممکن نشد؛ لطفاً فضای مرورگر را بررسی کن.";}});})();</script>' +
    '</body></html>\n';
}
const products = await api('products', { select: 'id,name,description,price,stock,image_url,category_id,is_active,created_at,length_cm,width_cm,height_cm', is_active: 'eq.true', order: 'id.asc', limit: '500' });
const activeProducts = products.filter(p => p.is_active && Number(p.price) > 0);
if (!activeProducts.length) throw new Error('هیچ محصول فعالی برای ساخت صفحات پیدا نشد؛ برای جلوگیری از پاک شدن sitemap عملیات متوقف شد.');
const ids = activeProducts.map(p => p.id).join(',');
const [images, variants] = await Promise.all([
  api('product_images', { select: 'id,product_id,image_url,sort_order,is_primary', product_id: 'in.(' + ids + ')', order: 'product_id.asc, is_primary.desc, sort_order.asc' }),
  api('product_variants', { select: 'id,product_id,stock,is_active,colors(name,is_active,hex_code)', product_id: 'in.(' + ids + ')', is_active: 'eq.true' })
]);
const optimizedUrls = new Map();
for (const image of images) {
  if (!image.image_url || optimizedUrls.has(image.image_url)) continue;
  try {
    optimizedUrls.set(image.image_url, await optimizeImage(image.image_url, image.product_id));
  } catch (error) {
    console.warn('Using original product image after optimization failed:', image.image_url, error.message);
  }
}
for (const product of activeProducts) {
  if (!product.image_url || optimizedUrls.has(product.image_url)) continue;
  try {
    optimizedUrls.set(product.image_url, await optimizeImage(product.image_url, product.id));
  } catch (error) {
    console.warn('Using original fallback image after optimization failed:', product.image_url, error.message);
  }
}
const optimizedImages = images.map(image => ({
  ...image,
  image_url: optimizedUrls.get(image.image_url) || image.image_url
}));
for (const product of activeProducts) {
  if (product.image_url) product.image_url = optimizedUrls.get(product.image_url) || product.image_url;
}
const outputRoot = 'product';
await fs.mkdir(outputRoot, { recursive: true });
const keep = new Set();
for (const p of activeProducts) {
  const dir = path.join(outputRoot, String(p.id));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'index.html'), productHtml(p, optimizedImages.filter(x => Number(x.product_id) === Number(p.id)), variants.filter(x => Number(x.product_id) === Number(p.id))), 'utf8');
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