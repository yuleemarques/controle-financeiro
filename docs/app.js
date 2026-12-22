/* App de controle financeiro. Sem dados no código: o endereço e a chave ficam só no aparelho. */
'use strict';
const $ = s => document.querySelector(s);
const tela = $('#tela'), nav = $('#nav');
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const CORES = ['#8a6a55', '#c7988c', '#93a283', '#d9925f', '#b4a596', '#8b97a3'];
const ICONES = {
  inicio: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  fatura: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6"/>',
  parcelas: '<path d="M4 7h16 M4 12h11 M4 17h7"/>',
  analise: '<path d="M12 3a9 9 0 1 0 9 9h-9z M15 3.500a9 9 0 0 1 5.500 5.500H15z"/>',
  receitas: '<path d="M12 19V5 M6 11l6-6 6 6 M5 21h14"/>',
  mais: '<path d="M12 5v14 M5 12h14"/>',
  atualizar: '<path d="M20 12a8 8 0 1 1-2.500-5.800 M20 3v4h-4"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`;

const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const ler = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

let acesso = ler('acesso');
let dados = ler('dados');
let aba = 'inicio', mesCaixa = null, mes = null, pessoa = 'Todas', erro = '', aviso = '', carregando = false;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => (n < 0 ? '-' : '') + 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const soma = (l, f) => l.reduce((s, i) => s + f(i), 0);
const valorDe = i => i.valorContado;

/* ---------- Datas e faturas ("aaaa-mm" é o mês do vencimento) ---------- */
const idx = f => Number(f.slice(0, 4)) * 12 + Number(f.slice(5, 7)) - 1;
const deIdx = n => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
const nomeMes = f => MESES[Number(f.slice(5, 7)) - 1];
const diaMes = d => `${Number(d.slice(8, 10))} ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const faturaDe = data => deIdx(idx(data) + 1);
const aberta = () => faturaDe(hojeLocal());

/* ---------- Cálculos ---------- */
const daFatura = f => dados.itens.filter(i => i.fatura === f && i.conferencia !== 'Conferido');
/** Meses que só existem nas abas antigas (sem data nem categoria). */
const antigo = f => (daFatura(f).length || f >= aberta() ? null : (dados.historico || []).find(h => h.mes === f && h.nubankTotal));
const total = f => { const h = antigo(f); return h ? h.nubankTotal : soma(daFatura(f), valorDe); };
const semParcela = d => d.replace(/\s*-?\s*(parcela\s*)?\d+\/\d+\s*$/i, '').trim();

/** Uma linha por compra parcelada (a ocorrência mais recente de cada uma). */
function series() {
  const m = new Map();
  dados.itens.forEach(i => {
    if (!i.totalParcelas || !i.fatura || i.conferencia === 'Conferido') return;
    const chave = [semParcela(i.descricao).toLowerCase(), i.totalParcelas, idx(i.fatura) - i.parcelaAtual].join('|');
    const atual = m.get(chave);
    if (!atual || i.parcelaAtual > atual.parcelaAtual) m.set(chave, i);
  });
  return [...m.values()];
}
/** Parcelas que vão cair na fatura f e ainda não têm linha na planilha. */
const previstas = f => series().filter(s => { const k = idx(f) - idx(s.fatura); return k > 0 && k <= s.totalParcelas - s.parcelaAtual; });

function projecao(f) {
  const l = daFatura(f), fixo = soma(l.filter(i => i.totalParcelas), valorDe) + soma(previstas(f), valorDe);
  const d = new Date(), dias = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return fixo + soma(l.filter(i => !i.totalParcelas), valorDe) / d.getDate() * dias;
}

/* ---------- Pedaços de tela ---------- */
const topo = (titulo, extra) => `<div class="topo"><h2>${titulo}</h2>${extra || ''}</div>`;
const barra = (p, cor, marcas) => `<div class="barra"><i style="width:${Math.max(0, Math.min(100, p))}%;background:${cor || 'var(--marrom)'}"></i>${marcas ? marcas.map(m => `<b style="left:${m}%"></b>`).join('') : ''}</div>`;
const corCategoria = c => { let n = 0; for (const x of String(c)) n += x.charCodeAt(0); return CORES[n % CORES.length]; };
const linhaItem = i => `<div class="card item"><em style="background:${corCategoria(i.categoria)}"></em><div><strong>${esc(i.descricao)}</strong><div class="peq">${diaMes(i.data)} · ${esc(i.categoria)} · ${esc(i.responsavel)}${i.conferencia === 'Conferido' ? ' · conferida' : ''}</div></div><span>${brl(i.valor)}</span></div>`;
const linhaSimples = (x, info) => `<div class="card item"><em style="background:var(--marrom)"></em><div><strong>${esc(x.nome)}</strong><div class="peq">${esc([info, x.parcela].filter(Boolean).join(' · '))}</div></div><span>${brl(x.valor)}</span></div>`;
const lista = l => l.length ? [...l].sort((a, b) => b.data.localeCompare(a.data) || b.linha - a.linha).map(linhaItem).join('') : '<p class="vazio">Nenhuma compra aqui.</p>';
const chips = (opcoes, atual, acao) => `<div class="chips">${opcoes.map(o => `<button type="button" class="${o === atual ? 'on' : ''}" data-${acao}="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
const faturas = () => [...new Set([aberta(), ...dados.itens.map(i => i.fatura), ...(dados.historico || []).filter(h => h.nubankTotal && h.mes < aberta()).map(h => h.mes)].filter(Boolean))].sort();
const seletorMes = (meses = faturas(), atual = mes, acao = 'mes') => `<div class="meses">${meses.map(f => `<button class="${f === atual ? 'on' : ''}" data-${acao}="${f}">${f.slice(0, 4)}<b>${nomeMes(f)}</b></button>`).join('')}</div>`;

function situacao(gasto) {
  const c = dados.config, uso = c.teto ? gasto / c.teto : 0;
  if (uso >= 1) return { uso, texto: 'Teto ultrapassado', cor: 'var(--alerta)', classe: 'alerta' };
  if (uso >= c.vermelho) return { uso, texto: `Passou de ${Math.round(c.vermelho * 100)}%`, cor: 'var(--alerta)', classe: 'alerta' };
  if (uso >= c.amarelo) return { uso, texto: `Passou de ${Math.round(c.amarelo * 100)}%`, cor: 'var(--laranja)', classe: '' };
  return { uso, texto: 'Dentro do teto', cor: 'var(--marrom)', classe: '' };
}

/* ---------- Telas ---------- */
const TELAS = {
  inicio() {
    const f = aberta(), gasto = total(f), s = situacao(gasto), c = dados.config;
    const prox = deIdx(idx(f) + 1), pp = previstas(prox), pend = previstas(f);
    const jaProx = daFatura(prox).filter(i => i.totalParcelas).concat(pp);
    return topo('Olá, Yu', `<button class="bola" data-atualizar aria-label="Atualizar">${svg('atualizar')}</button>`) +
      `<div class="card"><div class="linha"><span class="peq">Fatura de ${nomeMes(f)}, vence dia 8</span><span class="selo ${s.classe}">${s.texto}</span></div>
       <div class="grande">${brl(gasto)}</div>${barra(s.uso * 100, s.cor, [c.amarelo * 100, c.vermelho * 100])}
       <div class="linha peq"><span>${Math.round(s.uso * 100)}% do teto de ${brl(c.teto)}</span><span>${gasto <= c.teto ? 'restam ' + brl(c.teto - gasto) : 'passou ' + brl(gasto - c.teto)}</span></div></div>
       ${pend.length ? `<div class="aviso">Faltam entrar ${pend.length} parcela(s) nesta fatura: ${brl(soma(pend, valorDe))}.</div>` : ''}
       <div class="duas"><div class="card"><div class="peq">Previsão da fatura</div><div class="medio">${brl(projecao(f))}</div><div class="peq">no ritmo atual</div></div>
       <div class="card"><div class="peq">Parcelado em ${nomeMes(prox)}</div><div class="medio">${brl(soma(jaProx, valorDe))}</div><div class="peq">${jaProx.length} parcela(s)</div></div></div>
       <h3>Últimas compras</h3>` + lista([...dados.itens].sort((a, b) => b.data.localeCompare(a.data) || b.linha - a.linha).slice(0, 5));
  },

  fatura() {
    const h = antigo(mes);
    if (h) {
      return topo('Fatura', `<span class="selo">vence 08/${mes.slice(5, 7)}</span>`) + seletorMes() +
        `<div class="card"><div class="peq">Nubank, só a sua parte</div><div class="medio">${brl(h.nubankTotal)}</div></div>` +
        (h.nubank.map(x => linhaSimples(x)).join('') || '<p class="vazio">Sem itens detalhados neste mês.</p>');
    }
    const todas = dados.itens.filter(i => i.fatura === mes);
    const pessoas = ['Todas', ...dados.config.responsaveis];
    const l = todas.filter(i => pessoa === 'Todas' || i.responsavel === pessoa);
    return topo('Fatura', `<span class="selo">vence 08/${mes.slice(5, 7)}</span>`) + seletorMes() +
      `<div class="card linha"><div><div class="peq">Total${pessoa === 'Todas' ? '' : ' · ' + esc(pessoa)}</div><div class="medio">${brl(soma(l, valorDe))}</div></div><span class="selo">${l.length} lançamento(s)</span></div>` +
      chips(pessoas, pessoa, 'pessoa') + lista(l);
  },

  parcelas() {
    const f = aberta();
    const l = series().map(s => {
      // pagas até a fatura aberta: a linha mais recente mais os meses que já passaram
      const atual = Math.min(s.totalParcelas, s.parcelaAtual + Math.max(0, idx(f) - idx(s.fatura)));
      return { s, atual, resta: s.totalParcelas - atual, fim: deIdx(idx(s.fatura) + s.totalParcelas - s.parcelaAtual) };
    }).filter(x => x.fim >= f).sort((a, b) => b.resta - a.resta);
    const falta = soma(l, x => x.resta * x.s.valor), ultima = l.map(x => x.fim).sort().pop();
    return topo('Parcelas') +
      `<div class="card"><div class="peq">Falta pagar depois da fatura de ${nomeMes(f)}</div><div class="grande">${brl(falta)}</div><div class="peq">${ultima ? `Última parcela em ${nomeMes(ultima)} de ${ultima.slice(0, 4)}` : 'Nenhuma parcela em aberto'}</div></div>` +
      l.map(x => `<div class="card"><div class="linha"><strong style="font-weight:500">${esc(semParcela(x.s.descricao))}</strong><span class="selo">${x.atual}/${x.s.totalParcelas}</span></div>${barra(x.atual / x.s.totalParcelas * 100)}<div class="linha peq"><span>${brl(x.s.valor)} por mês · ${esc(x.s.responsavel)}</span><span>${x.resta ? 'faltam ' + x.resta : 'última'}</span></div></div>`).join('');
  },

  receitas() {
    const hist = dados.historico || [];
    if (!hist.length) return topo('Receitas') + '<p class="vazio">Nenhum mês encontrado. Toque em atualizar na tela inicial.</p>';
    const h = hist.find(x => x.mes === mesCaixa) || hist[hist.length - 1];
    const bloco = g => { const l = h.despesas.filter(d => d.grupo === g); return l.length ? `<h3>Despesas ${g.toLowerCase()}</h3>` + l.map(d => linhaSimples(d, d.pago ? 'pago' : 'em aberto')).join('') : ''; };
    return topo('Receitas') + seletorMes(hist.map(x => x.mes), h.mes, 'caixa') +
      `<div class="card"><div class="peq">Recebimentos</div><div class="grande">${brl(h.totalReceitas)}</div></div>
       <div class="duas"><div class="card"><div class="peq">Despesas</div><div class="medio">${brl(h.totalDespesas)}</div></div>
       <div class="card"><div class="peq">Saldo</div><div class="medio" style="${h.saldo < 0 ? 'color:var(--alerta)' : ''}">${brl(h.saldo)}</div></div></div>
       <h3>Entradas</h3>${h.receitas.map(x => linhaSimples(x)).join('') || '<p class="vazio">Sem entradas.</p>'}${bloco('Fixas')}${bloco('Variáveis')}`;
  },

  analise() {
    const ult = faturas().filter(f => f <= mes).slice(-5), max = Math.max(1, ...ult.map(total));
    const l = daFatura(mes), t = soma(l, valorDe);
    const grupo = campo => Object.entries(l.reduce((m, i) => (m[i[campo]] = (m[i[campo]] || 0) + i.valorContado, m), {})).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const bruto = soma(grupo('categoria'), x => x[1]) || 1;
    const ant = deIdx(idx(mes) - 1), tAnt = total(ant);
    const comp = !tAnt ? '' : mes >= aberta() ? '<span class="selo">parcial</span>' : `<span class="selo">${Math.round(Math.abs(t / tAnt - 1) * 100)}% ${t > tAnt ? 'maior' : 'menor'} que ${nomeMes(ant)}</span>`;
    return topo('Análise') + seletorMes() +
      `<div class="card"><div class="linha"><span class="peq">Comparação por mês</span>${comp}</div>
       <div class="col">${ult.map(f => `<div class="${f === mes ? 'on' : ''}">${Math.round(total(f)).toLocaleString('pt-BR')}<i style="height:${Math.max(3, total(f) / max * 90)}px"></i>${nomeMes(f)}</div>`).join('')}</div></div>
       ${antigo(mes) ? '<div class="aviso">Os meses antigos não têm categoria nem pessoa. O valor deles é só a sua parte no Nubank.</div>' : `<div class="card"><div class="peq" style="margin-bottom:8px">Por categoria</div>${grupo('categoria').map(([n, v]) => `<div class="cat"><div class="linha"><span>${esc(n)}</span><span class="peq">${brl(v)} · ${Math.round(v / bruto * 100)}%</span></div>${barra(v / bruto * 100, corCategoria(n))}</div>`).join('') || '<p class="vazio">Sem compras.</p>'}</div>
       <div class="card"><div class="peq" style="margin-bottom:6px">Por pessoa</div>${grupo('responsavel').map(([n, v]) => `<div class="linha" style="margin-top:6px"><span>${esc(n)}</span><strong style="font-weight:600">${brl(v)}</strong></div>`).join('')}</div>`}
       <button class="link" data-sair>Desconectar este aparelho</button>`;
  },
};

/* ---------- Nova compra ---------- */
function telaLancar() {
  nav.hidden = true;
  let quem = dados.config.responsaveis[0] || 'Eu';
  tela.innerHTML = topo('Nova compra', '<button class="bola" data-voltar aria-label="Fechar">✕</button>') +
    `<form id="f" novalidate>
     <label class="campo valor"><span class="peq">Valor</span><input name="valor" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
     <label class="campo"><span class="peq">Descrição</span><input name="descricao" maxlength="80" autocomplete="off"></label>
     <label class="campo"><span class="peq">Data</span><input name="data" type="date" value="${hojeLocal()}"></label>
     <label class="campo"><span class="peq">Parcelas (o valor acima é o de cada parcela)</span><select name="parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i ? i + 1 + ' vezes' : 'À vista'}</option>`).join('')}</select></label>
     <h3>De quem é?</h3><div id="quem">${chips(dados.config.responsaveis, quem, 'quem')}</div>
     <div class="card linha"><span class="peq">Depois desta compra</span><strong id="depois"></strong></div>
     <div class="aviso erro" id="msg" hidden></div>
     <button class="botao">Salvar compra</button></form>`;
  const f = $('#f');
  const numero = () => { const t = f.valor.value.trim().replace(/[R$\s]/g, ''); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };
  const previa = () => {
    const fat = faturaDe(f.data.value || hojeLocal()), v = numero() || 0;
    $('#depois').textContent = `${Math.round((total(fat) + v) / (dados.config.teto || 1) * 100)}% do teto de ${nomeMes(fat)}`;
  };
  f.oninput = () => { $('#msg').hidden = true; previa(); };
  $('#quem').onclick = e => {
    const b = e.target.closest('[data-quem]'); if (!b) return;
    quem = b.dataset.quem; $('#quem').innerHTML = chips(dados.config.responsaveis, quem, 'quem');
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const valor = Math.round(numero() * 100) / 100, desc = f.descricao.value.trim(), n = Number(f.parcelas.value);
    const falha = t => { const m = $('#msg'); m.textContent = t; m.hidden = false; };
    if (!(valor > 0)) return falha('Digite o valor da compra.');
    if (!desc) return falha('Digite uma descrição.');
    if (!f.data.value) return falha('Escolha a data.');
    const b = f.querySelector('.botao'); b.disabled = true; b.textContent = 'Salvando...';
    try {
      await api('add', { item: { data: f.data.value, descricao: n > 1 ? `${desc} - Parcela 1/${n}` : desc, valor, responsavel: quem } });
    } catch (err) {
      b.disabled = false; b.textContent = 'Salvar compra';
      return falha(`${err.message} Antes de tentar de novo, confira na Fatura se a compra já entrou.`);
    }
    aviso = 'Compra salva.'; aba = 'inicio';
    desenhar(); atualizar();
  };
  previa();
  scrollTo(0, 0);
}

/* ---------- Primeiro acesso ---------- */
function telaAcesso() {
  nav.hidden = true;
  tela.innerHTML = topo('Conectar') +
    `<p class="peq" style="margin:0 2px 12px">Cole o endereço do app da web e a sua chave. Ficam salvos só neste aparelho.</p>
     <form id="f" novalidate><label class="campo"><span class="peq">Endereço</span><input name="url" type="url" autocomplete="off" autocapitalize="off"></label>
     <label class="campo"><span class="peq">Chave</span><input name="chave" type="password" autocomplete="off" autocapitalize="off"></label>
     <div class="aviso erro" id="msg" hidden></div><button class="botao">Entrar</button></form>`;
  const f = $('#f');
  f.onsubmit = async e => {
    e.preventDefault();
    const url = f.url.value.trim(), chave = f.chave.value.trim(), m = $('#msg'), b = f.querySelector('.botao');
    const falha = t => { m.textContent = t; m.hidden = false; b.disabled = false; b.textContent = 'Entrar'; acesso = null; };
    // a chave só pode ir para o Google (ou para o teste no próprio computador)
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) && !url.startsWith(location.origin + '/')) return falha('O endereço deve começar com https://script.google.com/macros/s/ e terminar em /exec.');
    if (!chave) return falha('Cole a chave.');
    b.disabled = true; b.textContent = 'Conectando...';
    acesso = { url, chave };
    try { dados = await api('list'); } catch (err) { return falha(err.message); }
    guardar('acesso', acesso); guardar('dados', dados);
    desenhar();
  };
}

/* ---------- Comunicação ---------- */
async function api(action, extra) {
  let r;
  try {
    // text/plain evita a pré-consulta que o Apps Script não responde
    const res = await fetch(acesso.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: acesso.chave, action, ...extra }) });
    r = await res.json();
  } catch (e) { throw new Error('Não consegui falar com a planilha. Verifique a internet.'); }
  if (!r.ok) throw new Error(r.error === 'nao_autorizado' ? 'Chave incorreta.' : `A planilha recusou o pedido (${r.error}).`);
  return r.data;
}

async function atualizar() {
  if (carregando) return;
  carregando = true; erro = '';
  try { dados = await api('list'); guardar('dados', dados); }
  catch (e) { erro = e.message + ' Mostrando os últimos dados salvos.'; }
  carregando = false;
  if (!nav.hidden) desenhar();
}

function desenhar() {
  if (!acesso || !dados) return telaAcesso();
  if (!mes) mes = aberta();
  const msg = erro ? `<div class="aviso erro">${esc(erro)}</div>` : aviso ? `<div class="aviso">${esc(aviso)}</div>` : '';
  tela.innerHTML = msg + TELAS[aba]();
  nav.hidden = false;
  const m = $('.meses'), on = m && m.querySelector('.on');
  if (on) m.scrollLeft = on.offsetLeft - m.offsetLeft - (m.clientWidth - on.clientWidth) / 2;
  nav.innerHTML = `<div class="pill">${Object.keys(TELAS).map(n => `<button class="${n === aba ? 'on' : ''}" data-aba="${n}" aria-label="${n}">${svg(n)}</button>`).join('')}</div><button class="mais" data-lancar aria-label="Nova compra">${svg('mais')}</button>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.aba) { aba = d.aba; aviso = ''; desenhar(); scrollTo(0, 0); }
  else if (d.mes) { mes = d.mes; desenhar(); }
  else if (d.caixa) { mesCaixa = d.caixa; desenhar(); }
  else if (d.pessoa) { pessoa = d.pessoa; desenhar(); }
  else if ('lancar' in d) { aviso = ''; telaLancar(); }
  else if ('voltar' in d) desenhar();
  else if ('atualizar' in d) { aviso = ''; atualizar(); }
  else if ('sair' in d && confirm('Desconectar e apagar os dados deste aparelho?')) { localStorage.clear(); acesso = dados = null; desenhar(); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && acesso && dados) atualizar(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
desenhar();
if (acesso && dados) atualizar();
