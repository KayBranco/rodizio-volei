// node test_cofrinho.js  (sem dependências)
const assert = require('assert');
global.window = { RV: { UI: { h() {}, toast() {} }, Screens: {} } };
require('./pay.js');
const { resolver, calcular } = global.window.RV;
let n = 0;
function caso(existentes, nome, esperado, apelidos = {}, ocupados = []) {
  const al = Object.fromEntries(existentes.map(x => [x.toLowerCase(), { nome: x }]));
  const r = resolver(al, apelidos, nome, new Set(ocupados)); n++;
  const obtido = r.id ? r.id : r.duvida ? '?' + r.duvida.slice().sort().join(',') : 'novo';
  assert.strictEqual(obtido, esperado, nome + ' em [' + existentes + ']: ' + obtido);
}
// certeza
caso(['Thiago N'], 'thiago n', 'thiago n');
caso(['Thiago N'], 'Tiago N.', 'thiago n');
caso(['Ílion'], 'Ilion', 'ílion');
caso(['Gabriel'], 'Gabriell', 'gabriel');
caso(['Mellão'], 'Melão', 'mellão');
caso(['Rafael Cardoso'], 'Rafael C', 'rafael cardoso');
caso(['Thiago H', 'Thiago N'], 'Thiago N', 'thiago n');
caso(['Guilherme N', 'Guilherme T'], 'Guilherme T', 'guilherme t');
// pessoas diferentes
caso(['Thiago N'], 'Thiago H', 'novo');
caso(['Pedro N'], 'Pedro H', 'novo');
caso(['Miguel Lima'], 'Miguel J', 'novo');
caso(['Pi'], 'Plinio', 'novo');
// dúvida: nunca chutar
caso(['Thiago H', 'Thiago N'], 'Thiago', '?thiago h,thiago n');
caso(['Pedro H'], 'Pedro', '?pedro h');
caso(['Rafael Cardoso'], 'Rafael', '?rafael cardoso');
caso(['Rafael Cardoso'], 'Rafa', '?rafael cardoso');
caso(['Bruno'], 'Bruna', '?bruno');
caso(['Nicolas'], 'Nico', '?nicolas');
caso(['Thiago'], 'Thiago N', '?thiago');
// memória das respostas
caso(['Rafael Cardoso'], 'Rafa', 'rafael cardoso', { rafa: 'rafael cardoso' });
caso(['Thiago H', 'Thiago N'], 'Thiago', '?thiago h,thiago n', { thiago: 'thiago n' });
// mesma lista: quem já entrou não é reaproveitado
caso(['Thiago N'], 'Thiago', 'novo', {}, ['thiago n']);
// preços
const t = [[1, 800], [4, 3000], [8, 5000]];
[0, 800, 1600, 2400, 3000, 3800, 4600, 5000, 5000, 5800].forEach((v, i) => { assert.strictEqual(calcular(i, t), v); n++; });
// excluir aluno: só de um mês ou de tudo
const mk = () => ({ datas: { d: ['ana', 'bia'] }, extra: { ana: 2 }, manual: { ana: 100 }, pago: { ana: 100 }, resolvidos: { 'd|a': 'ana' } });
const banco = () => ({ alunos: { ana: { nome: 'Ana' }, bia: { nome: 'Bia' } }, meses: { '2026-11': mk(), '2026-12': mk() }, apelidos: { aninha: 'ana' }, duvidas: [{ ids: ['ana', 'bia'] }] });
const b1 = banco(); global.window.RV.apagarAluno(b1, 'ana', '2026-12');
assert.deepStrictEqual(b1.meses['2026-12'], { datas: { d: ['bia'] }, extra: {}, manual: {}, pago: {}, resolvidos: {} }); n++;
assert.ok(b1.alunos.ana && b1.meses['2026-11'].pago.ana === 100); n++;
const b2 = banco(); global.window.RV.apagarAluno(b2, 'ana');
assert.ok(!JSON.stringify(b2).includes('"ana"') && b2.alunos.bia); n++;
console.log(n + ' verificações OK');
