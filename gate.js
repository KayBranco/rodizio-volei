/* gate.js — acesso por código com validade, conferido no Supabase. */
(function () {
  'use strict';
  const RV = window.RV, { h, toast } = RV.UI, KEY = 'rv-acesso';
  const URL_ = 'https://xnvhbmoywdpmbflkwxdq.supabase.co/rest/v1/rpc/validar';
  const CHAVE = 'sb_publishable_SmvfiYVdYVbXxCYcrQuydg_TWSsYEtl'; // chave pública
  // WhatsApp do suporte: só números, com 55 + DDD (ex.: 5511999998888). Vazio = botão escondido.
  const WHATSAPP = '5512991166617';
  let conferido = false;

  function zap(texto, classe) {
    if (!WHATSAPP) return null;
    // a saudação é montada de novo no clique, para acompanhar o horário. O código de acesso nunca vai na mensagem.
    const link = () => 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(saudacao() + ', Kaiky! Tudo bem? ' + texto);
    return h('a', { class: classe, href: link(), target: '_blank', rel: 'noopener', onclick: e => { e.currentTarget.href = link(); } }, 'Falar no WhatsApp');
  }
  function saudacao() {
    const hora = new Date().getHours();
    return hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite';
  }
  // semáforo do vencimento: [dias até, cor, significado]
  const FAIXAS = [[3, 'vermelho', 'vence em até 3 dias'], [7, 'laranja', 'vence em até 7 dias'], [14, 'amarelo', 'vence em até 14 dias'], [Infinity, 'verde', 'mais de 14 dias']];
  const cor = dias => FAIXAS.find(f => dias <= f[0])[1];
  const ler = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const gravar = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* sem armazenamento */ } };
  // sem internet, vale por até 14 dias desde a última confirmação no servidor; atrasar o relógio invalida
  const SEM_CONFIRMAR = 14 * 864e5;
  const noPrazo = s => !!s.expira && Date.now() < Date.parse(s.expira) && Date.now() > (s.visto || 0) - 36e5;
  const valido = s => noPrazo(s) && (!s.confirmado || Date.now() - s.confirmado < SEM_CONFIRMAR);

  function aparelho() {
    let id = localStorage.getItem('rv-aparelho');
    if (!id) {
      id = '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
      localStorage.setItem('rv-aparelho', id);
    }
    return id;
  }

  async function consultar(codigo) {
    const r = await fetch(URL_, { method: 'POST', headers: { apikey: CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, aparelho: aparelho() }) });
    if (r.status === 400 && (await r.json()).message === 'limite_aparelhos') return 'limite';
    if (!r.ok) throw new Error(r.status);
    return r.json(); // data de vencimento, ou null se inválido/vencido
  }

  function revalidar(s) {
    if (conferido) return;
    conferido = true;
    consultar(s.codigo).then(resposta => {
      const expira = resposta === 'limite' ? null : resposta;
      gravar({ codigo: s.codigo, expira, visto: Date.now(), confirmado: Date.now() });
      if (expira !== s.expira) RV.render(); // renovado ou cancelado
    }).catch(() => { /* sem internet: segue com a data salva */ });
  }

  RV.acesso = () => ({ codigo: ler().codigo, aparelho: aparelho() });
  RV.rpc = async (funcao, corpo) => {
    const r = await fetch(URL_.replace(/validar$/, funcao), { method: 'POST', headers: { apikey: CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const txt = await r.text(), json = txt ? JSON.parse(txt) : null;
    if (!r.ok) throw new Error((json && json.message) || r.status);
    return json;
  };
  // app reaberto depois de um tempo: confirma de novo
  if (window.document) document.addEventListener('visibilitychange', () => { if (!document.hidden) { conferido = false; const s = ler(); if (valido(s)) revalidar(s); } });

  RV.bloqueio = function (app) {
    const s = ler();
    if (valido(s)) { gravar(Object.assign(s, { visto: Math.max(Date.now(), s.visto || 0), confirmado: s.confirmado || Date.now() })); revalidar(s); return false; }
    const campo = h('input', { placeholder: 'Código de acesso', autocapitalize: 'characters', autocomplete: 'off' });
    campo.value = s.codigo || '';
    const entrar = h('button', { class: 'pri', onclick: async () => {
      const codigo = campo.value.trim().toUpperCase();
      if (!codigo) return toast('Digite o código.', true);
      entrar.disabled = true;
      try {
        const expira = await consultar(codigo);
        if (expira === 'limite') toast('Este código já está em uso no limite de aparelhos.', true);
        else if (expira) { gravar({ codigo, expira, visto: Date.now(), confirmado: Date.now() }); conferido = true; RV.render(); return; }
        else toast('Código inválido ou vencido.', true);
      } catch (e) { toast('Não consegui conferir. Verifique a internet.', true); }
      entrar.disabled = false;
    } }, 'Entrar');
    app.appendChild(h('div', { style: { maxWidth: '360px', margin: '15vh auto', display: 'grid', gap: '10px' } },
      h('h1', {}, 'VôleiTime'),
      h('div', { class: 'mut' }, noPrazo(s) ? 'Conecte-se à internet e toque em Entrar para confirmar seu acesso.' : s.codigo ? 'Seu acesso venceu. Renove para continuar.' : 'Digite o código que você recebeu.'),
      campo, entrar,
      zap(s.codigo ? 'Estou com problemas com meu código de acesso ao VôleiTime. Pode me ajudar?' : 'Quero conseguir um código de acesso ao VôleiTime. Pode me ajudar?', 'zap'),
      h('a', { class: 'sm-t', href: 'privacidade.html', style: { textAlign: 'center' } }, 'Privacidade e termos'),
      // quem venceu não perde os dados
      localStorage.getItem('rv-cofrinho') ? h('button', { class: 'sm ghost', onclick: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([localStorage.getItem('rv-cofrinho')], { type: 'application/json' })), download: 'cofrinho-backup.json' });
        document.body.appendChild(a); a.click(); a.remove();
      } }, 'Baixar meus dados') : null));
    return true;
  };

  RV.avisoAcesso = function () {
    const s = ler(), dias = Math.max(0, Math.ceil((Date.parse(s.expira) - Date.now()) / 864e5));
    const data = new Date(s.expira).toLocaleDateString('pt-BR'), c = cor(dias);
    const prazo = dias === 1 ? 'falta 1 dia' : 'faltam ' + dias + ' dias';
    const dica = h('span', { class: 'sem-dica', id: 'sem-dica' },
      h('b', {}, 'Seu acesso: ' + prazo),
      ...FAIXAS.slice().reverse().map(([, nome, txt]) => h('span', { class: nome === c ? 'atual' : '' }, h('i', { class: 'sem-cor ' + nome }), txt)));
    // a legenda abre dentro do cartão, empurrando o resto para baixo (não cobre nada)
    const bolinha = h('button', { type: 'button', class: 'sem-btn', 'aria-label': 'Semáforo do acesso: ' + c + ', ' + prazo, 'aria-expanded': 'false', 'aria-controls': 'sem-dica', onclick: e => abrirLegenda(e.currentTarget.getAttribute('aria-expanded') !== 'true') },
      h('i', { class: 'sem-cor ' + c }));
    return h('div', { class: 'sem ' + c },
      bolinha,
      h('span', { class: 'sem-txt' }, 'Acesso válido até ' + data + ' · ' + prazo),
      zap(dias <= 14 ? 'Meu acesso ao VôleiTime vence em ' + data + ' e quero renovar. Pode me ajudar?' : 'Preciso de uma ajuda com o VôleiTime.', 'zap sm'),
      dica);
  };
  function abrirLegenda(abrir) {
    const b = document.querySelector('.sem-btn');
    if (!b) return;
    b.setAttribute('aria-expanded', String(abrir));
    b.parentNode.classList.toggle('aberto', abrir);
  }
  if (window.document) {
    document.addEventListener('click', e => { if (!e.target.closest('.sem')) abrirLegenda(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') abrirLegenda(false); });
  }
  RV.corAcesso = cor;
})();
