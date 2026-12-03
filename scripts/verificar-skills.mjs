// Confere se a lista SKILLS (JavaScript do index.html) e a cópia sem JavaScript (HTML dentro de #skcards)
// têm as mesmas categorias e os mesmos itens, na mesma ordem, e se todo ícone usado existe no sprite
// (<symbol id="ic-...">, no começo do <body>).
//
//   node scripts/verificar-skills.mjs              -> só confere (sai com erro e mostra as diferenças)
//   node scripts/verificar-skills.mjs --atualizar  -> reescreve a cópia sem JavaScript a partir da lista
//
// Sem dependências: lê o index.html como texto.

import fs from 'node:fs';
import path from 'node:path';

const arquivo = path.resolve(process.argv.find((a) => a.endsWith('.html')) || 'index.html');
const atualizar = process.argv.includes('--atualizar');
let html = fs.readFileSync(arquivo, 'utf8');

// 1. A lista, como está no JavaScript
const iniLista = html.indexOf('var SKILLS = ');
if (iniLista < 0) throw new Error(`não achei "var SKILLS" no ${path.basename(arquivo)}`);
const fimLista = html.indexOf('\n      ];', iniLista);
const SKILLS = Function(`return ${html.slice(iniLista + 'var SKILLS = '.length, fimLista + '\n      ]'.length)}`)();
const simbolos = new Set([...html.matchAll(/<symbol id="ic-([^"]+)"/g)].map((m) => m[1]));

// 2. A cópia sem JavaScript
const abre = '<div class="skcards" id="skcards">';
const ini = html.indexOf(abre);
const fim = html.indexOf('\n        </div>', ini);
if (ini < 0 || fim < 0) throw new Error('não achei a cópia sem JavaScript (#skcards)');
const copia = html.slice(ini + abre.length, fim);
const decodifica = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");
const daCopia = [...copia.matchAll(/<article class="skcard">([\s\S]*?)<\/article>/g)].map((m) => ({
  categoria: decodifica((m[1].match(/<\/span>([^<]+)<\/h3>/) || [])[1] || ''),
  icone: (m[1].match(/skcard__icone"><svg[^>]*><use href="#ic-([^"]+)"/) || [])[1],
  itens: [...m[1].matchAll(/<use href="#ic-([^"]+)"\/><\/svg><\/span><span class="skill__nome">([^<]+)<\/span>/g)].map((x) => [decodifica(x[2]), x[1]]),
}));

// 3. Compara (nomes, ordem e ícones)
const diferencas = [];
const n = Math.max(SKILLS.length, daCopia.length);
for (let k = 0; k < n; k++) {
  const a = SKILLS[k], b = daCopia[k];
  if (!a) { diferencas.push(`a cópia tem a categoria a mais "${b.categoria}"`); continue; }
  if (!b) { diferencas.push(`falta na cópia a categoria "${a.categoria}"`); continue; }
  if (a.categoria !== b.categoria) diferencas.push(`categoria ${k + 1}: lista "${a.categoria}" x cópia "${b.categoria}"`);
  if (a.icone !== b.icone) diferencas.push(`"${a.categoria}": ícone da lista "${a.icone}" x cópia "${b.icone}"`);
  const ia = a.itens.map((x) => x.join('·')), ib = b.itens.map((x) => x.join('·'));
  if (ia.join('|') !== ib.join('|')) diferencas.push(`"${a.categoria}": lista [${ia.join(', ')}] x cópia [${ib.join(', ')}]`);
}
for (const cat of SKILLS) {
  if (!simbolos.has(cat.icone)) diferencas.push(`ícone "${cat.icone}" (da categoria "${cat.categoria}") não existe no sprite`);
  for (const [nome, icone] of cat.itens) if (!simbolos.has(icone)) diferencas.push(`ícone "${icone}" (de "${nome}") não existe no sprite`);
}

const total = SKILLS.reduce((s, c) => s + c.itens.length, 0);
if (atualizar) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const icone = (k) => `<svg aria-hidden="true"><use href="#ic-${k}"/></svg>`;
  const nova = '\n' + SKILLS.map((cat) => `            <article class="skcard">
              <h3 class="skcard__titulo"><span class="skcard__icone">${icone(cat.icone)}</span>${esc(cat.categoria)}</h3>
              <ul class="skgrade">
${cat.itens.map(([nome, ic]) => `                <li class="skill"><span class="skill__logo">${icone(ic)}</span><span class="skill__nome">${esc(nome)}</span></li>`).join('\n')}
              </ul>
            </article>`).join('\n');
  html = html.slice(0, ini + abre.length) + nova + html.slice(fim);
  fs.writeFileSync(arquivo, html);
  console.log(`Cópia sem JavaScript reescrita a partir da lista (${SKILLS.length} categorias, ${total} itens).`);
  const faltam = diferencas.filter((d) => d.includes('não existe no sprite'));
  if (faltam.length) { console.error('Atenção:\n- ' + faltam.join('\n- ')); process.exit(1); }
} else if (diferencas.length) {
  console.error('A lista SKILLS e a cópia sem JavaScript estão diferentes:\n- ' + diferencas.join('\n- '));
  console.error('\nPara corrigir: node scripts/verificar-skills.mjs --atualizar');
  process.exit(1);
} else {
  console.log(`OK: lista e cópia iguais (${SKILLS.length} categorias, ${total} itens; ícones no sprite).`);
}
