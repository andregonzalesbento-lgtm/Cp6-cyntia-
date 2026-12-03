// Prints e gravações dos sites dos projetos para os cartões do portfólio.
//
// Para cada projeto com site no ar:
//   - prints no desktop (1280 x 800) e no celular (390 x 844), em WebP (os extras vão para PASTA_PRINTS);
//   - midia 'gravacao': gravação da tela com rolagem lenta (~17 s), convertida para MP4 (H.264) e
//     WebM (VP8), sem áudio, até 3 MB cada, mais o quadro de imagem (poster) em WebP;
//   - midia 'slides': N prints em pontos diferentes da página (na tela 'formato'), para a apresentação de
//     imagens, e um print do celular para o papel colado no canto do cartão (<slug>-celular.webp).
// A rolagem sempre para antes do rodapé (lá podem aparecer nomes e contatos).
//
// Como rodar (o Playwright não é dependência do projeto; use um já instalado):
//   PLAYWRIGHT_PATH=<pasta>/node_modules/playwright/index.mjs \
//   FFMPEG=<caminho do ffmpeg completo, com libx264 e libvpx> \
//   PASTA_PRINTS=<pasta para os prints extras> node scripts/capturar-prints.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_PATH ? pathToFileURL(process.env.PLAYWRIGHT_PATH).href : 'playwright');

// Edite aqui. formato = moldura do cartão: 'desktop' (navegador) ou 'celular'
// (SumaUma e OceanGuard usam o vídeo do YouTube; para voltar à gravação de tela, use midia: 'gravacao'.)
const PROJETOS = [
  { slug: 'a-escolha-certa', url: 'https://cp-1-2-tri-tv-time-do-andre-kayto-r.vercel.app', formato: 'desktop', midia: 'slides', quantos: 4 },
  // ocultar: textos que não devem aparecer nos prints (ex.: a saudação com o nome do cliente de teste)
  { slug: 'techstore', url: 'https://cp5-andre.vercel.app', formato: 'desktop', midia: 'slides', quantos: 4, ocultar: ['Olá,'] },
];
const TELAS = { desktop: { width: 1280, height: 800, isMobile: false }, celular: { width: 390, height: 844, isMobile: true } };
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const DURACAO_ROLAGEM = 18000, LIMITE_VIDEO = 3 * 1024 * 1024, LIMITE_IMG_KB = 80, FOLGA_RODAPE = 600;

const pastaAssets = path.resolve('assets/projetos');
const pastaPrints = path.resolve(process.env.PASTA_PRINTS || 'capturas');
fs.mkdirSync(pastaAssets, { recursive: true }); fs.mkdirSync(pastaPrints, { recursive: true });
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gravacoes-'));

const navegador = await chromium.launch();
const conversor = await (await navegador.newContext()).newPage();

// PNG -> WebP pelo Chromium (sem metadados), baixando a qualidade até caber no limite
async function paraWebp(png, largura, destino) {
  const b64 = await conversor.evaluate(async ({ b64, largura, limite }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = largura; c.height = Math.round(img.height * largura / img.width);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let q = 0.82, url;
    do { url = c.toDataURL('image/webp', q); q -= 0.06; } while (url.length * 0.75 > limite * 1024 && q > 0.3);
    return url.split(',')[1];
  }, { b64: png.toString('base64'), largura, limite: LIMITE_IMG_KB });
  fs.writeFileSync(destino, Buffer.from(b64, 'base64'));
  return Math.round(fs.statSync(destino).size / 1024);
}

async function abrir(tela, extra = {}) {
  const t = TELAS[tela];
  const ctx = await navegador.newContext({ viewport: { width: t.width, height: t.height }, isMobile: t.isMobile, hasTouch: t.isMobile, reducedMotion: 'no-preference', ...extra });
  const page = await ctx.newPage();
  return { ctx, page };
}
// Esconde (visibility: hidden) os menores elementos cujo texto começa com um dos trechos pedidos
async function ocultar(page, trechos) {
  if (!trechos || !trechos.length) return;
  await page.evaluate((trechos) => {
    document.querySelectorAll('body *').forEach((el) => {
      const t = el.textContent.trim();
      if (trechos.some((x) => t.startsWith(x)) && ![...el.children].some((f) => trechos.some((x) => f.textContent.trim().startsWith(x)))) el.style.visibility = 'hidden';
    });
  }, trechos);
}
const fimDaRolagem = (page) => page.evaluate((folga) => Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight - folga, innerHeight * 4)), FOLGA_RODAPE);

for (const p of PROJETOS) {
  // prints nas duas telas
  for (const tela of ['desktop', 'celular']) {
    const { ctx, page } = await abrir(tela, { deviceScaleFactor: tela === 'celular' ? 2 : 1 });
    await page.goto(p.url, { waitUntil: 'networkidle', timeout: 60000 }); await page.waitForTimeout(1500);
    await ocultar(page, p.ocultar);
    const usado = (tela === p.formato && p.midia === 'gravacao') || (tela === 'celular' && p.midia === 'slides');
    const destino = path.join(usado ? pastaAssets : pastaPrints, `${p.slug}-${tela}.webp`);
    console.log(`${p.slug} print ${tela}: ${await paraWebp(await page.screenshot(), tela === 'celular' ? 780 : 1280, destino)} KB${usado ? ' (poster do cartão)' : ''}`);

    // apresentação de imagens: vários pontos da página
    if (tela === p.formato && p.midia === 'slides') {
      await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
      const fim = await fimDaRolagem(page);
      for (let i = 0; i < p.quantos; i++) {
        await page.evaluate((y) => scrollTo(0, y), Math.round(fim * i / (p.quantos - 1)));
        await page.waitForTimeout(1200);
        const kb = await paraWebp(await page.screenshot(), tela === 'celular' ? 780 : 1280, path.join(pastaAssets, `${p.slug}-${i + 1}.webp`));
        console.log(`${p.slug} slide ${i + 1}: ${kb} KB`);
      }
    }
    await ctx.close();
  }
  if (p.midia !== 'gravacao') continue;

  // gravação com rolagem lenta
  const t0 = Date.now();
  const { ctx, page } = await abrir(p.formato, { recordVideo: { dir: temp, size: { width: TELAS[p.formato].width, height: TELAS[p.formato].height } } });
  await page.goto(p.url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1200);
  const inicio = (Date.now() - t0) / 1000;                 // corta a tela em branco do carregamento
  const fim = await fimDaRolagem(page);
  await page.evaluate(({ dur, fim }) => new Promise((ok) => {
    document.documentElement.style.scrollBehavior = 'auto';
    const t = performance.now();
    (function passo(agora) {
      const k = Math.min(1, (agora - t) / dur), suave = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      scrollTo(0, fim * suave);
      if (k < 1) requestAnimationFrame(passo); else setTimeout(ok, 1500);
    })(t);
  }), { dur: DURACAO_ROLAGEM, fim });
  const bruto = await page.video().path();
  await ctx.close();

  const webm = path.join(pastaAssets, `${p.slug}-gravacao.webm`);
  for (const kbps of [1100, 800, 550, 400]) {
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-ss', String(inicio), '-i', bruto, '-an', '-c:v', 'libvpx', '-b:v', `${kbps}k`, '-maxrate', `${kbps * 1.3 | 0}k`, '-bufsize', `${kbps * 2}k`, '-deadline', 'good', webm]);
    if (fs.statSync(webm).size <= LIMITE_VIDEO) break;
  }
  const mp4 = path.join(pastaAssets, `${p.slug}-gravacao.mp4`);
  for (const crf of [26, 30, 34, 38]) {                     // H.264 para Safari/iPhone, baixando a qualidade até caber
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-ss', String(inicio), '-i', bruto, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-movflags', '+faststart', mp4]);
    if (fs.statSync(mp4).size <= LIMITE_VIDEO) break;
  }
  console.log(`${p.slug} gravação: MP4 ${(fs.statSync(mp4).size / 1048576).toFixed(2)} MB, WebM ${(fs.statSync(webm).size / 1048576).toFixed(2)} MB`);
}

await navegador.close();
fs.rmSync(temp, { recursive: true, force: true });
