// LinkSwift 手机版自测：无头 Chromium + 路由拦截模拟迅雷云盘页/接口/直链服务器
// 用法: node test/selftest.mjs   （playwright-core 复用 ~/workspace/tools/shots 的）
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const require = createRequire('/home/hatch/workspace/tools/shots/package.json');
const { chromium } = require('playwright-core');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const SCRIPT = fs.readFileSync(path.join(ROOT, 'LinkSwift-mobile.user.js'), 'utf8');
const VERSION = (SCRIPT.match(/@version\s+([\d.]+)/) || [])[1];
const OUT = HERE;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`); };

// 测试文件：3.5MB 确定性内容
const FILE_SIZE = Math.floor(3.5 * 1024 * 1024);
const FILE_BUF = Buffer.alloc(FILE_SIZE);
for (let i = 0; i < FILE_SIZE; i++) FILE_BUF[i] = (i * 31 + 7) % 251;
const FILE_SHA = crypto.createHash('sha256').update(FILE_BUF).digest('hex');
const FILES = [
  { id: 'file001', name: '米麻薯.zip', kind: 'drive#file', size: FILE_SIZE },
  { id: 'file002', name: '说明.txt', kind: 'drive#file', size: 2048 },
];
let scenario = 'ok'; // ok | chunk503 | chunk404 | probe403
const reqLog = [];

const mockPage = `<!doctype html><html style="font-size:37.5px"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>迅雷云盘</title>
<style>body{margin:0;font-family:sans-serif;background:#f5f6f8}.hd{background:#3f85ff;color:#fff;padding:14px;font-size:17px}
.row{background:#fff;margin:10px;padding:16px;border-radius:10px;font-size:15px}.row.selected{outline:2px solid #3f85ff}</style></head>
<body><div class="hd">迅雷云盘 · 全部文件 &gt; 我的转存 &gt; 小麻薯</div>
<div class="row selected" id="row1">☑ 米麻薯.zip · 3.5MB</div>
<div class="row" id="row2">☐ 说明.txt</div><div style="padding:20px;color:#999;font-size:13px">迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。迅雷云盘文件列表占位内容，用于模拟真实页面祖先节点文本较长。</div>
<script>
localStorage.setItem('credentials_test', JSON.stringify({access_token:'TESTTOKEN',token_type:'Bearer'}));
localStorage.setItem('captcha_0123456789abcdef', JSON.stringify({token:'CAP'}));
localStorage.setItem('deviceid', 'a'.repeat(32));
fetch('https://api-pan.xunlei.com/drive/v1/files?space=&limit=100').then(r=>r.json()).then(j=>{window.__mockLoaded=j.files.length;});
</script></body></html>`;

const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
  args: ['--no-sandbox'],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  acceptDownloads: true,
});
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://pan.xunlei.com' }).catch(() => {});

// 通用：迅雷直链/镜像域名（先注册，优先级低）
await ctx.route('https://*.xunlei.com/**', async (route) => {
  const req = route.request(); const url = req.url(); const range = req.headers()['range'] || '';
  reqLog.push({ url, range, scenario });
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range,content-length' };
  if (scenario === 'probe403' && range === 'bytes=0-0')
    return route.fulfill({ status: 403, headers: cors, body: 'forbidden' });
  if (scenario === 'sizemismatch' && range === 'bytes=0-0')
    return route.fulfill({ status: 206, headers: { ...cors, 'content-range': `bytes 0-0/${FILE_SIZE + 100}`, 'content-length': '1' }, body: FILE_BUF.subarray(0, 1) });
  if ((scenario === 'chunk503' || scenario === 'chunk404') && range !== 'bytes=0-0')
    return route.fulfill({ status: scenario === 'chunk503' ? 503 : 404, headers: cors, body: 'err' });
  const m = range.match(/bytes=(\d+)-(\d+)/);
  if (m) {
    const s = +m[1], e = Math.min(+m[2], FILE_SIZE - 1);
    if (scenario === 'ok' && range !== 'bytes=0-0') await new Promise(r => setTimeout(r, 350)); // 放慢看进度
    if (scenario === 'truncated' && range !== 'bytes=0-0') { const half = Math.floor((e - s + 1) / 2); return route.fulfill({ status: 206, headers: { ...cors, 'content-range': `bytes ${s}-${e}/${FILE_SIZE}`, 'content-length': String(half) }, body: FILE_BUF.subarray(s, s + half) }); }
    return route.fulfill({ status: 206, headers: { ...cors, 'content-range': `bytes ${s}-${e}/${FILE_SIZE}`, 'content-length': String(e - s + 1), 'content-type': 'application/zip' }, body: FILE_BUF.subarray(s, e + 1) });
  }
  return route.fulfill({ status: 200, headers: { ...cors, 'content-length': String(FILE_SIZE) }, body: FILE_BUF });
});
// 依赖 CDN -> 本地 vendor
await ctx.route('https://unpkg.com/**', async (route) => {
  const name = path.basename(new URL(route.request().url()).pathname);
  const file = path.join(HERE, 'vendor', name);
  if (fs.existsSync(file)) return route.fulfill({ status: 200, contentType: name.endsWith('.css') ? 'text/css' : 'text/javascript', body: fs.readFileSync(file) });
  return route.fulfill({ status: 404, body: '' });
});
// 迅雷接口
await ctx.route('https://api-pan.xunlei.com/**', async (route) => {
  const url = route.request().url();
  const cors = { 'access-control-allow-origin': 'https://pan.xunlei.com', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  const idm = url.match(/\/drive\/v1\/files\/(\w+)/);
  if (idm) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ web_content_link: 'https://vod0001-test-vip-lixian.xunlei.com/dl/米麻薯.zip?sign=test' }) });
  return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ files: FILES }) });
});
// 迅雷页面
await ctx.route('https://pan.xunlei.com/**', (route) =>
  route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: mockPage }));

const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e.message || e)));
await page.addInitScript(SCRIPT);
await page.goto('https://pan.xunlei.com/', { waitUntil: 'domcontentloaded', timeout: 15000 });

// 1) 启动与浮动按钮
await page.waitForSelector('#ls-mobile-float-btn', { timeout: 10000 }).catch(() => {});
await page.waitForFunction(() => window.__lsMainReady === true, null, { timeout: 10000 }).catch(() => {});
const st1 = await page.evaluate(() => ({
  floatBtn: !!document.getElementById('ls-mobile-float-btn'),
  gear: !!document.getElementById('ls-mobile-menu-btn'),
  mainReady: window.__lsMainReady === true,
  depError: window.__lsDepError || '',
  captured: Object.keys(window.__lsCapturedFiles || {}).length,
  mockLoaded: window.__mockLoaded || 0,
}));
check('脚本启动 __lsMainReady', st1.mainReady, st1.depError);
check('浮动「下载助手」按钮出现', st1.floatBtn);
check('⚙️ 菜单按钮出现', st1.gear);
check('接口捕获文件列表', st1.captured === 2, `captured=${st1.captured}`);
await page.screenshot({ path: path.join(OUT, '01-page.png') });

// 更新日志弹窗可能弹出，先关掉
const closeSwal = async () => { const b = await page.$('.swal2-confirm'); if (b && await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(400); } };
await page.waitForTimeout(800); await closeSwal();

// 2) 点下载助手 -> 取链弹窗
await page.click('#ls-mobile-float-btn');
await page.waitForTimeout(1500);
await page.waitForSelector('.pl-item[data-link]', { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(600);
const dlg = await page.evaluate(() => {
  const popup = document.querySelector('.swal2-popup');
  const item = document.querySelector('.pl-item[data-link]');
  const btns = [...document.querySelectorAll('.ls-clean-wrap button')].map(b => b.textContent.trim());
  const oldBtns = item ? [...item.querySelectorAll(':scope > button')].map(b => ({ t: b.textContent.trim().slice(0, 8), disp: getComputedStyle(b).display })) : [];
  const title = document.querySelector('.swal2-title');
  const hc = document.querySelector('.swal2-html-container');
  return {
    popup: !!popup, popupW: popup ? popup.getBoundingClientRect().width : 0, vw: innerWidth,
    title: title ? title.textContent.trim() : '', titleFont: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
    itemName: item ? item.getAttribute('data-name') : '', link: item ? item.getAttribute('data-link') : '',
    btns, oldBtns,
    hcOverflowY: hc ? getComputedStyle(hc).overflowY : '', hcTouch: hc ? getComputedStyle(hc).touchAction : '',
    banner: (document.getElementById('ls-mobile-banner') || {}).textContent || '',
  };
});
check('取链弹窗渲染', dlg.popup && !!dlg.itemName, `title=${dlg.title} file=${dlg.itemName}`);
check('弹窗按钮齐全(Cloudn/多线程/Alook/光鸭/复制直链)', ['☁️ Cloudn高速下载', '🚀 多线程下载', '⬇️ Alook下载', '☁️ 光鸭云添加', '📋 复制直链'].every(t => dlg.btns.includes(t)), dlg.btns.join(' | '));
check('Cloudn按钮是主按钮(第一位)', dlg.btns[0] === '☁️ Cloudn高速下载', dlg.btns[0] || 'none');
const cloudnUrl = await page.evaluate(() => window.__lsCloudnResolveUrl ? window.__lsCloudnResolveUrl('https://pan.xunlei.com/s/ABC123?pwd=xy12') : '');
check('Cloudn scheme 拼接正确', cloudnUrl === 'cloudn://resolve?text=' + encodeURIComponent('https://pan.xunlei.com/s/ABC123?pwd=xy12'), cloudnUrl);
const shareDetect = await page.evaluate(() => window.__lsShareUrl ? window.__lsShareUrl() : 'missing');
check('自己网盘页不误判分享链接', shareDetect === '', String(shareDetect));
check('旧按钮(增强/IDM等)隐藏', dlg.oldBtns.length > 0 && dlg.oldBtns.every(b => b.disp === 'none'), JSON.stringify(dlg.oldBtns));
check('弹窗字号正常(根字号37.5px下标题≤20px)', dlg.titleFont > 0 && dlg.titleFont <= 20, `titleFont=${dlg.titleFont}px`);
check('弹窗宽度≤94vw', dlg.popupW <= dlg.vw * 0.94 + 2, `w=${Math.round(dlg.popupW)}/${dlg.vw}`);
check('弹窗内容区可滑动样式', ['auto', 'scroll'].includes(dlg.hcOverflowY), `overflowY=${dlg.hcOverflowY} touchAction=${dlg.hcTouch}`);
await page.screenshot({ path: path.join(OUT, '02-dialog.png') });

// 3) 复制直链
await page.evaluate(() => { [...document.querySelectorAll('.ls-clean-wrap button')].find(b => b.textContent.includes('复制直链')).click(); });
await page.waitForTimeout(500);
const copyTxt = await page.evaluate(() => [...document.querySelectorAll('.ls-clean-wrap button')].map(b => b.textContent.trim()).join('|'));
const verBadge = await page.evaluate((v) => document.querySelector('.ls-clean-wrap')?.textContent.includes('LinkSwift 手机版 v' + v), VERSION);
check('弹窗显示版本号 v'+VERSION, !!verBadge);
check('复制直链按钮反馈', copyTxt.includes('已复制'), copyTxt);

// 4) 多线程下载成功（探针+分片+拼Blob+触发下载，校验内容哈希）
scenario = 'ok'; reqLog.length = 0;
const dlPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
await page.evaluate(() => { [...document.querySelectorAll('.ls-clean-wrap button')].find(b => b.textContent.includes('多线程下载')).click(); });
let sawProgress = '';
for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(200);
  const t = await page.evaluate(() => { const b = [...document.querySelectorAll('.ls-clean-wrap button')].find(x => x.textContent.includes('多线程')); return b ? b.textContent.trim() : ''; });
  if (/%/.test(t)) { sawProgress = t; break; }
}
const dl = await dlPromise;
let dlOk = false, dlDetail = 'no download event';
if (dl) {
  const p = path.join(OUT, 'downloaded.bin'); await dl.saveAs(p);
  const buf = fs.readFileSync(p);
  dlOk = buf.length === FILE_SIZE && crypto.createHash('sha256').update(buf).digest('hex') === FILE_SHA;
  dlDetail = `name=${dl.suggestedFilename()} size=${buf.length} shaMatch=${dlOk}`;
}
check('多线程下载完成且内容完整', dlOk, dlDetail);
check('保存文件名带正确后缀(米麻薯.zip)', !!dl && dl.suggestedFilename() === '米麻薯.zip', dl ? dl.suggestedFilename() : 'none');
check('多线程进度显示', !!sawProgress, sawProgress);
const chunkReqs = reqLog.filter(r => r.range && r.range !== 'bytes=0-0');
check('探针+分片请求发出', reqLog.some(r => r.range === 'bytes=0-0') && chunkReqs.length >= 4, `probe+${chunkReqs.length} chunks`);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(OUT, '03-download-done.png') });

// 5) 503 / 404 / 探针403 报错横幅
async function errorScenario(name, sc, expectSub, shot) {
  scenario = sc;
  await page.evaluate(() => { const b = document.getElementById('ls-mobile-banner'); if (b) b.remove(); });
  await page.waitForFunction(() => [...document.querySelectorAll('.ls-clean-wrap button')].some(b => b.textContent.includes('多线程下载')), null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => { [...document.querySelectorAll('.ls-clean-wrap button')].find(b => b.textContent.includes('多线程')).click(); });
  const ok = await page.waitForFunction((sub) => {
    const b = document.getElementById('ls-mobile-banner');
    return b && b.textContent.includes(sub);
  }, expectSub, { timeout: 25000 }).then(() => true).catch(() => false);
  const banner = await page.evaluate(() => (document.getElementById('ls-mobile-banner') || {}).textContent || '');
  check(name, ok && !banner.includes('CORS'), banner.slice(0, 120));
  await page.screenshot({ path: path.join(OUT, shot) });
}
await errorScenario('分片503报错横幅(原主机重试+镜像兜底)', 'chunk503', 'HTTP503', '04-error-503.png');
await errorScenario('分片404报错横幅', 'chunk404', 'HTTP404', '05-error-404.png');
await errorScenario('探针403报错横幅', 'probe403', '探针返回403', '06-error-probe403.png');
// 截断分片/大小不一致：不得保存半成品（无 download 事件）
async function noSaveScenario(name, sc, expectSub) {
  scenario = sc;
  let dlCount = 0; const onDl = () => dlCount++;
  page.on('download', onDl);
  await page.evaluate(() => { const b = document.getElementById('ls-mobile-banner'); if (b) b.remove(); });
  await page.waitForFunction(() => [...document.querySelectorAll('.ls-clean-wrap button')].some(b => b.textContent.includes('多线程下载')), null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => { [...document.querySelectorAll('.ls-clean-wrap button')].find(b => b.textContent.includes('多线程')).click(); });
  const ok = await page.waitForFunction((sub) => { const b = document.getElementById('ls-mobile-banner'); return b && b.textContent.includes(sub); }, expectSub, { timeout: 25000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  page.off('download', onDl);
  check(name, ok && dlCount === 0, `bannerOk=${ok} downloads=${dlCount}`);
}
await noSaveScenario('分片截断不保存半成品', 'truncated', '分片长度不对');
await noSaveScenario('取链大小不一致拦下不保存', 'sizemismatch', '取链大小不一致');
scenario = 'ok';

// 6) 文件选择器流程（取消勾选后点下载助手）
await page.evaluate(() => { document.querySelector('.swal2-close')?.click(); });
await page.waitForTimeout(500);
await page.evaluate(() => document.getElementById('row1').classList.remove('selected'));
await page.click('#ls-mobile-float-btn');
await page.waitForSelector('#ls-mobile-picker', { timeout: 8000 }).catch(() => {});
const pickerOk = await page.evaluate(() => !!document.getElementById('ls-mobile-picker'));
check('读不到勾选时弹文件选择器', pickerOk);
await page.screenshot({ path: path.join(OUT, '07-picker.png') });
if (pickerOk) {   await page.evaluate(() => { [...document.querySelectorAll('#ls-mobile-picker div')].find(d => d.textContent.trim().startsWith('☐') && d.textContent.includes('米麻薯.zip') && d.textContent.length < 25).click(); });
  await page.evaluate(() => { [...document.querySelectorAll('#ls-mobile-picker button')].find(b => b.textContent.includes('确定取直链')).click(); });
  await page.waitForSelector('.pl-item[data-link]', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
    const again = await page.evaluate(() => !!document.querySelector('.pl-item[data-link] .ls-clean-wrap'));
  check('选择器选文件后取链弹窗', again);
}

check('页面无未捕获 JS 错误', pageErrors.length === 0, pageErrors.slice(0, 3).join(' ; '));

await browser.close();
const passed = results.filter(r => r.ok).length;
console.log(`\n=== 自测结果 v${VERSION}: ${passed}/${results.length} 通过 ===`);
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ version: VERSION, passed, total: results.length, results, pageErrors }, null, 2));
process.exit(passed === results.length ? 0 : 1);
