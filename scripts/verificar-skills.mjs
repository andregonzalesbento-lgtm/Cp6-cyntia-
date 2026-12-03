// Confere se a lista SKILLS (JavaScript do index.html) e a cópia sem JavaScript (HTML dentro de #skcards)
// têm as mesmas categorias e os mesmos itens, na mesma ordem.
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

// 1. A lista e os ícones, como estão no JavaScript
function literal(inicio, fecho) {
  const i = html.indexOf(inicio);
  if (i < 0) throw new Error(`não achei "${inicio}" no ${path.basename(arquivo)}`);
  const j = html.indexOf(fecho, i);
  return html.slice(i + inicio.length, j + fecho.length - 1);
}
const SKILLS = Function(`return ${literal('var SKILLS = ', '\n      ];')}`)();
const ICONES = Function(`return ${literal('var ICONES_SKILL = ', '\n      };')}`)();

// 2. A cópia sem JavaScript
const abre = '<div class="skcards" id="skcards">';
const ini = html.indexOf(abre);
const fim = html.indexOf('\n        </div>', ini);
if (ini < 0 || fim < 0) throw new Error('não achei a cópia sem JavaScript (#skcards)');
const copia = html.slice(ini + abre.length, fim);
const decodifica = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");
const daCopia = [...copia.matchAll(/<article class="skcard">([\s\S]*?)<\/article>/g)].map((m) => ({
  categoria: decodifica((m[1].match(/<\/span>([^<]+)<\/h3>/) || [])[1] || ''),
  itens: [...m[1].matchAll(/<span class="skill__nome">([^<]+)<\/span>/g)].map((x) => decodifica(x[1])),
}));

// 3. Compara
const diferencas = [];
const n = Math.max(SKILLS.length, daCopia.length);
for (let k = 0; k < n; k++) {
  const a = SKILLS[k], b = daCopia[k];
  if (!a) { diferencas.push(`a cópia tem a categoria a mais "${b.categoria}"`); continue; }
  if (!b) { diferencas.push(`falta na cópia a categoria "${a.categoria}"`); continue; }
  if (a.categoria !== b.categoria) diferencas.push(`categoria ${k + 1}: lista "${a.categoria}" x cópia "${b.categoria}"`);
  const ia = a.itens.map((x) => x[0]), ib = b.itens;
  if (ia.join('|') !== ib.join('|')) diferencas.push(`"${a.categoria}": lista [${ia.join(', ')}] x cópia [${ib.join(', ')}]`);
}
for (const cat of SKILLS) for (const [nome, icone] of cat.itens) if (!ICONES[icone]) diferencas.push(`ícone "${icone}" (de "${nome}") não existe em ICONES_SKILL`);
for (const cat of SKILLS) if (!ICONES[cat.icone]) diferencas.push(`ícone "${cat.icone}" (da categoria "${cat.categoria}") não existe em ICONES_SKILL`);

if (atualizar) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const nova = '\n' + SKILLS.map((cat) => `            <article class="skcard">
              <h3 class="skcard__titulo"><span class="skcard__icone">${ICONES[cat.icone] || ''}</span>${esc(cat.categoria)}</h3>
              <ul class="skgrade">
${cat.itens.map(([nome, icone]) => `                <li class="skill"><span class="skill__logo">${ICONES[icone] || ''}</span><span class="skill__nome">${esc(nome)}</span></li>`).join('\n')}
              </ul>
            </article>`).join('\n');
  html = html.slice(0, ini + abre.length) + nova + html.slice(fim);
  fs.writeFileSync(arquivo, html);
  console.log(`Cópia sem JavaScript reescrita a partir da lista (${SKILLS.length} categorias, ${SKILLS.reduce((s, c) => s + c.itens.length, 0)} itens).`);
} else if (diferencas.length) {
  console.error('A lista SKILLS e a cópia sem JavaScript estão diferentes:\n- ' + diferencas.join('\n- '));
  console.error('\nPara corrigir: node scripts/verificar-skills.mjs --atualizar');
  process.exit(1);
} else {
  console.log(`OK: lista e cópia iguais (${SKILLS.length} categorias, ${SKILLS.reduce((s, c) => s + c.itens.length, 0)} itens).`);
}
