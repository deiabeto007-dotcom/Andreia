/**
 * A ÚLTIMA MISSÃO — SALVE JESUS
 * Oito capítulos baseados nos Evangelhos (Semana da Paixão, c. 30 d.C.).
 * Falas bíblicas são paráfrases fiéis com referência; os diálogos do viajante são ficção.
 *
 * Mapas: 1 caractere = célula de 2 m. Norte (topo) longe da câmera.
 *  # muralha   C casa   = muro baixo   | coluna   T oliveira   Y palmeira   M banca   J jarros
 *  W poço   t mesa baixa   F fogueira   L lampião   B facho de luz   X portão   G sepulcro
 *  . piso   , terra   P início do jogador
 * Ângulos: 0 = olhando para o sul (para a câmera), PI = para o norte.
 */

const N = Math.PI;
const L = Math.PI / 2; // olhando para leste (+x)
const O = -Math.PI / 2; // olhando para oeste

// ======================================================================== CAPÍTULO I
const cap1 = {
  id: 'chegada',
  conto: {
    numero: 'I', titulo: 'A Chegada', ref: 'Mateus 21:1–11 · João 12:12–19',
    texto: 'No seu tempo, entre manuscritos esquecidos, você encontrou uma frase: "deliberaram prender Jesus à traição e matá-lo". A Lâmpada do Tempo acendeu-se na sua mão. Quando a luz se apagou, você estava às portas de Jerusalém, seis dias antes da Páscoa. A multidão cortava ramos de palmeira. Um homem vinha montado num jumentinho.',
  },
  ambiente: 'tarde',
  piso: 'calcario',
  corParede: 'calcario',
  corFacho: 'osso',
  mapa: [
    '########X########',
    '#CCC...,,,...CCC#',
    '#CC.Y..,,,..Y.CC#',
    '#C.....,,,.....C#',
    '#.M....,,,....M.#',
    '#...Y..,,,..Y...#',
    '#J.....,,,.....J#',
    '#..T...,,,...T..#',
    '#.....,,,,,.....#',
    '#.M...,,,,,...M.#',
    '#..Y..,,,,,..Y..#',
    '#.....,,,,,.....#',
    '#T.J..,,,,,..W.T#',
    '#TT...,,,,,...TT#',
    '#T....,,,,,....T#',
    '#T.B..,,,,,....T#',
    '#.....,,,,,.....#',
    '#.......P.......#',
    '#.....,,,,,.....#',
    '#################',
  ],
  atores: {
    jesus: { cel: [8, 18], ang: N, visivel: false },
    jumento: { tipo: 'jumento', cel: [8, 18], ang: N, visivel: false },
    joao: { cel: [10, 2], ang: 0 },
    madalena: { cel: [6, 2], ang: 0 },
    comerciante: { cel: [3, 4], ang: L, nome: 'Comerciante', povo: 0 },
    mulher: { cel: [12, 8], ang: O, nome: 'Mulher de Betânia', povo: 1 },
    fariseu: { elenco: 'anciao', cel: [12, 3], ang: O, nome: 'Fariseu' },
    r1: { elenco: 'romano', cel: [5, 1], ang: 0, guarda: { grupo: 'porta' } },
    r2: { elenco: 'romano', cel: [11, 1], ang: 0, guarda: { grupo: 'porta' } },
    p1: { cel: [6, 5], ang: L, povo: 2, spec: { item: 'ramo' } },
    p2: { cel: [10, 5], ang: O, povo: 3, spec: { item: 'ramo' } },
    p3: { cel: [6, 7], ang: L, povo: 4, spec: { item: 'ramo' } },
    p4: { cel: [10, 7], ang: O, povo: 5, spec: { item: 'ramo' } },
    p5: { cel: [5, 9], ang: L, povo: 6, spec: { item: 'ramo' } },
    p6: { cel: [11, 9], ang: O, povo: 7, spec: { item: 'ramo' } },
    p7: { cel: [5, 11], ang: L, povo: 1, spec: { item: 'ramo' } },
    p8: { cel: [11, 11], ang: O, povo: 0, spec: { item: 'ramo' } },
    p9: { cel: [5, 13], ang: L, povo: 3, spec: { item: 'ramo' } },
    p10: { cel: [11, 13], ang: O, povo: 2, spec: { item: 'ramo' } },
    p11: { cel: [6, 3], ang: L, povo: 5, spec: { item: 'ramo' } },
    p12: { cel: [10, 3], ang: O, povo: 4, spec: { item: 'ramo' } },
  },
  etapas: [
    {
      id: 'chegada',
      rodar: async (J) => {
        await J.cena(async () => {
          J.pose('jogador', 'ajoelhado');
          J.camera({ alvo: [8, 15], dist: 30, pitch: 62, dur: 0 });
          await J.legenda('Jerusalém, primavera do ano 30. Faltam seis dias para a Páscoa.', 'João 12:1');
          J.som('chegada');
          J.tremor(0.4, 0.8);
          J.camera({ alvo: 'jogador', dist: 11, pitch: 40, dur: 3 });
          await J.esperar(1.2);
          J.pose('jogador', 'pe');
          await J.falar([
            ['narrador', 'A Lâmpada do Tempo ainda pulsa na sua mão. No manuscrito, uma única frase: "deliberaram prender Jesus à traição e matá-lo" (Mateus 26:4).'],
            ['voce', 'Se houve uma conspiração, alguém a planejou. E se alguém a planejou, alguém pode impedi-la.'],
          ]);
        });
        await J.objetivo('Siga a estrada até a multidão', () => J.jogador().pos.z < J.posDe([8, 12]).z, { alvo: [8, 11] });
      },
    },
    {
      id: 'hosana',
      preparar: (J) => { J.posicionar('jogador', [6, 11], L); },
      rodar: async (J) => {
        await J.cena(async () => {
          J.mostrar('jumento');
          J.mostrar('jesus');
          J.posicionar('jumento', [8, 18], N);
          J.montar('jesus', 'jumento');
          J.posicionar('jogador', [6, 10], L);
          J.camera({ alvo: [8, 15], dist: 16, pitch: 42, dur: 0 });
          J.foco('jesus');
          await J.legenda('"Eis que o teu rei vem a ti, manso, montado num jumentinho."', 'Zacarias 9:9 · Mateus 21:5');
          for (let i = 1; i <= 12; i++) J.pose(`p${i}`, 'celebrar');
          J.som('multidao');
          J.mover('jumento', [[8, 15], [8, 10]], 1.5, { esperar: false });
          J.camera({ alvo: 'jesus', dist: 14, pitch: 40, dur: 4, seguir: 'jesus' });
          await J.falar([['p5', 'Hosana ao Filho de Davi! Bendito o que vem em nome do Senhor! Hosana nas alturas!']]);
          await J.esperarQue(() => J.dist('jumento', [8, 10]) < 0.5 || J.pulando);
          J.olhar('jesus', 'jogador');
          J.camera({ alvo: 'jogador', dist: 7, pitch: 30, dur: 2 });
          await J.legenda('Por um instante, ele olha para você. Como quem já o conhecia.');
          J.olhar('jesus', null);
          J.mover('jumento', [[8, 4], [8, 1]], 1.6, { esperar: false });
          J.camera({ alvo: [8, 4], dist: 16, pitch: 44, dur: 4 });
          await J.esperarQue(() => J.dist('jumento', [8, 2]) < 1.2 || J.pulando);
          await J.legenda('"Vede que nada conseguis! Eis que o mundo todo vai após ele."', 'João 12:19');
          J.desmontar('jesus');
          J.mostrar('jesus', false);
          J.mostrar('jumento', false);
          for (let i = 1; i <= 12; i++) J.pose(`p${i}`, 'pe');
          J.foco('jogador');
        });
        await J.tarefas([
          {
            alvo: 'comerciante', rotulo: 'Falar',
            rodar: async () => {
              await J.falar([
                ['comerciante', 'Viu os sacerdotes no Pórtico? Ficaram pálidos. Dizem que, se deixarem, todos vão crer nele — e os romanos virão tomar o nosso lugar e a nossa nação.'],
                ['voce', 'Quem diz isso?'],
                ['comerciante', 'Os que mandam. Eles temem mais a Roma do que a Deus. Mas isso eu não disse, ouviu?'],
              ]);
              J.pista('medoRoma', 'Os líderes temem que Roma destrua a nação por causa de Jesus (Jo 11:48)');
            },
          },
          {
            alvo: 'mulher', rotulo: 'Falar',
            rodar: async () => {
              await J.falar([
                ['mulher', 'Eu estava em Betânia. Lázaro estava morto havia quatro dias — e ele o chamou para fora do túmulo!'],
                ['mulher', 'Agora ouvi que os chefes dos sacerdotes querem matar Lázaro também, porque muitos creem por causa dele.'],
              ]);
              J.pista('lazaro', 'Os chefes dos sacerdotes planejam matar também Lázaro (Jo 12:10)');
            },
          },
          {
            alvo: 'fariseu', rotulo: 'Falar',
            rodar: async () => {
              await J.falar([
                ['fariseu', 'Ruído, ramos, gritos. Isso termina com soldados nas ruas.'],
                ['voce', 'O senhor sabe de algo?'],
                ['fariseu', 'Sei que Caifás, o sumo sacerdote, convocou o conselho para a casa dele, à noite. Um conselho não se reúne à noite para rezar.'],
              ]);
              J.pista('conselho', 'Caifás convocou o conselho para a sua casa, à noite (Mt 26:3)');
            },
          },
        ], 3, { texto: 'Converse com o comerciante, a mulher de Betânia e o fariseu (as pessoas com luz)' });
      },
    },
    {
      id: 'discipulos',
      preparar: (J) => { if (J.dist([8, 11]) > 30) J.posicionar('jogador', [8, 12], N); },
      rodar: async (J) => {
        await J.objetivo('Encontre João, discípulo de Jesus, perto da porta', () => J.perto('joao', 2.2), { alvo: 'joao' });
        J.olhar('joao', 'jogador');
        await J.falar([
          ['joao', 'Você estava na estrada. Vi o Mestre olhar para você. Ele não olha assim para qualquer um.'],
          ['joao', 'Sou João, filho de Zebedeu. Quem é você?'],
        ]);
        const r = await J.escolher('joao', 'O que você responde?', [
          { texto: 'Venho de muito longe. Vim avisar: querem prender o Mestre à traição.', valor: 'aviso' },
          { texto: 'Sou só um viajante, curioso a respeito dele.', valor: 'viajante' },
          { texto: 'Venho do futuro. Sei o que vai acontecer.', valor: 'futuro' },
        ], 'joao-apresentacao');
        if (r === 'aviso') {
          await J.falar([['joao', 'Muitos dizem isso. Mas você fala como quem sabe. Fique perto de nós.']]);
          J.confianca('joao', 1);
          J.flag('avisouJoao', true);
        } else if (r === 'viajante') {
          await J.falar([['joao', 'Então venha e veja. Foi assim que ele me chamou também.']]);
        } else {
          await J.falar([['joao', '...Ele disse que veríamos coisas maiores. Não pensei que fossem assim. Não repita isso a Pedro — ele já anda nervoso.']]);
          J.flag('disseFuturo', true);
        }
        J.olhar('joao', null);
        await J.objetivo('Fale com Maria Madalena', () => J.perto('madalena', 2.2), { alvo: 'madalena' });
        J.olhar('madalena', 'jogador');
        await J.falar([
          ['madalena', 'Essa luz na sua mão não treme com o vento. Que lâmpada é essa?'],
          ['voce', 'Uma que me trouxe até aqui.'],
          ['madalena', 'O Mestre fala da sua "hora". Diz que o Filho do Homem será entregue. Pedro não quer ouvir. Eu ouço — e tenho medo.'],
        ]);
        const m = await J.escolher('madalena', 'Ela espera a sua resposta.', [
          { texto: 'Eu vou protegê-lo. Prometo.', valor: 'proteger' },
          { texto: 'Que hora é essa de que ele fala?', valor: 'hora' },
        ], 'madalena-hora');
        if (m === 'proteger') {
          await J.falar([['madalena', 'Ele não pede proteção a ninguém. Mas fique perto. Talvez ele precise de alguém que fique.']]);
          J.confianca('madalena', 1);
        } else {
          await J.falar([['madalena', 'A hora em que o grão de trigo cai na terra e morre. Foi o que ele disse. Eu não entendi. Acho que não queria entender.']]);
          J.flag('ouviuHora', true);
        }
        J.olhar('madalena', null);
        J.abrirPortao();
        await J.objetivo('Entre em Jerusalém', () => J.naSaida(), { alvo: [8, 0] });
      },
    },
  ],
};

// ======================================================================== CAPÍTULO II
const cap2 = {
  id: 'conselho',
  conto: {
    numero: 'II', titulo: 'O Conselho da Noite', ref: 'Mateus 26:3–5 · João 11:47–53',
    texto: 'Dois dias antes da Páscoa, à noite, as lamparinas do palácio do sumo sacerdote ficaram acesas até tarde. Os chefes dos sacerdotes e os anciãos do povo reuniram-se com Caifás. Você precisa ouvir o que eles decidem — e sair dali sem que ninguém saiba que você esteve lá.',
  },
  ambiente: 'noite',
  piso: 'pedra',
  lampioesAcesos: true,
  mapa: [
    '##############X##',
    '#CCCCCCCCCCCC...#',
    '#CCCCCCCCCCCC.L.#',
    '#.L....B.....#..#',
    '#....|...|...#..#',
    '#............#..#',
    '#..J....F...M#..#',
    '#............#..#',
    '#....|...|...#..#',
    '#...............#',
    '####.#######.####',
    '#...............#',
    '#.C.C.....C.C.T.#',
    '#...............#',
    '#C.....P......C.#',
    '#################',
  ],
  deco: [
    { tipo: 'mesinha', cel: [2, 7] }, { tipo: 'tabuinha', cel: [2, 7], id: 'tabuinha', interativo: true },
    { tipo: 'mesinha', cel: [11, 4] }, { tipo: 'selo', cel: [11, 4], id: 'selo', interativo: true },
    { tipo: 'mesinha', cel: [15, 5] }, { tipo: 'carta', cel: [15, 5], id: 'carta', interativo: true },
  ],
  atores: {
    caifas: { cel: [6, 1], visivel: false },
    sacerdote: { cel: [7, 1], visivel: false },
    anciao: { cel: [8, 1], visivel: false },
    g1: { elenco: 'guardaTemplo', cel: [2, 5], ang: L, guarda: { grupo: 'patio', ativo: true, patrulha: [[2, 5], [11, 5]] } },
    g2: { elenco: 'guardaTemplo', cel: [11, 9], ang: N, guarda: { grupo: 'patio', ativo: true, patrulha: [[11, 9], [11, 7], [3, 7], [3, 9]] } },
    g3: { elenco: 'guardaTemplo', cel: [9, 6], ang: 0, guarda: { grupo: 'patio', ativo: true } },
    g4: { elenco: 'guardaTemplo', cel: [14, 8], ang: N, guarda: { grupo: 'patio', ativo: true, patrulha: [[14, 8], [14, 3]] } },
  },
  etapas: [
    {
      id: 'infiltrar',
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: [8, 6], dist: 24, pitch: 55, dur: 0 });
          await J.legenda('Os chefes dos sacerdotes e os anciãos do povo reuniram-se no palácio do sumo sacerdote, chamado Caifás.', 'Mateus 26:3');
          J.camera({ alvo: 'jogador', dist: 14, pitch: 48, dur: 2.5 });
          await J.falar([
            ['narrador', 'FURTIVO cobre a lanterna: você anda devagar e quase não é visto no escuro. A luz das fogueiras e lampiões revela você.'],
            ['narrador', 'Os guardas só enxergam à frente. Chegue por trás e use AÇÃO para derrubá-los sem alarde. Se um guarda alertar os outros, a missão falha.'],
          ]);
        });
        J.regras({ cones: true, falhaAoSerVisto: 'Os guardas do sumo sacerdote viram você.' });
        await J.objetivo('Chegue sob a janela do conselho sem ser visto', () => J.perto([10, 3], 1.4), { alvo: [10, 3] });
      },
    },
    {
      id: 'escutar',
      preparar: (J) => { J.regras({ cones: true, falhaAoSerVisto: 'Os guardas do sumo sacerdote viram você.' }); },
      rodar: async (J) => {
        J.meta('Escute o conselho (segure AÇÃO junto à janela)', [10, 3]);
        await J.interagir([10, 3], 'Escutar', { segurar: 4.5, raio: 1.6 });
        await J.falar([
          ['anciao', 'Este homem faz muitos sinais. Se o deixarmos assim, todos crerão nele, e virão os romanos e tomarão o nosso lugar e a nação.'],
          ['caifas', 'Vocês não entendem nada. Não percebem que é melhor que um só homem morra pelo povo, do que pereça a nação inteira?'],
          ['sacerdote', 'Mas não durante a festa. O povo está com ele. Haveria tumulto.'],
          ['caifas', 'Então à noite. Longe da multidão. Dizem que há um dos Doze disposto a nos levar até ele.'],
        ]);
        J.pista('veredito', 'Caifás: "é melhor que um só homem morra pelo povo" (Jo 11:50)');
      },
    },
    {
      id: 'provas',
      preparar: (J) => { J.regras({ cones: true, falhaAoSerVisto: 'Os guardas do sumo sacerdote viram você.' }); },
      rodar: async (J) => {
        await J.tarefas([
          {
            alvo: () => J.decoPos('tabuinha'), rotulo: 'Examinar', segurar: 1.2,
            rodar: async () => {
              J.deco('tabuinha', false);
              await J.falar([['narrador', 'Uma tabuinha de cera: nomes de guardas do Templo escalados para "a noite combinada", depois da ceia da Páscoa.']]);
              J.pista('escala', 'Guardas do Templo escalados para a noite depois da ceia');
            },
          },
          {
            alvo: () => J.decoPos('selo'), rotulo: 'Examinar', segurar: 1.2,
            rodar: async () => {
              await J.falar([['narrador', 'O selo do sumo sacerdote sobre uma ordem: "à coorte, que acompanhe os servos do Templo com lanternas, tochas e armas".']]);
              J.pista('ordem', 'Ordem para a coorte ir "com lanternas, tochas e armas" (Jo 18:3)');
            },
          },
          {
            alvo: () => J.decoPos('carta'), rotulo: 'Ler', segurar: 1.2,
            rodar: async () => {
              await J.falar([['narrador', 'Uma carta enrolada: "...e pelo preço combinado, Judas, filho de Simão Iscariotes, indicará o lugar onde ele passa a noite."']]);
              const c = await J.escolher('voce', 'Isto prova a traição. Mas, se a carta sumir, alguém vai notar.', [
                { texto: 'Levar a carta como prova', valor: 'levar' },
                { texto: 'Memorizar e deixar a carta onde estava', valor: 'memorizar' },
              ], 'carta');
              if (c === 'levar') {
                J.deco('carta', false);
                J.flag('cartaLevada', true);
                J.pista('carta', 'Carta: Judas Iscariotes indicará o lugar, "pelo preço combinado"');
                J.anunciar('narrador', 'Um guarda ouviu o papiro estalar...');
                const g = J.ator('g4');
                g.g.suspeita = Math.max(g.g.suspeita, 0.55);
                g.g.ultimo.copy(J.jogador().pos);
              } else {
                J.flag('cartaMemorizada', true);
                J.pista('cartaMemoria', 'Você memorizou: Judas indicará o lugar em troca de dinheiro');
              }
            },
          },
        ], 3, { texto: 'Encontre provas da conspiração' });
      },
    },
    {
      id: 'fuga',
      preparar: (J) => { J.regras({ cones: true, falhaAoSerVisto: 'Os guardas do sumo sacerdote viram você.' }); },
      rodar: async (J) => {
        J.abrirPortao();
        await J.objetivo('Fuja pelo portão dos fundos', () => J.naSaida(), { alvo: [14, 0] });
      },
    },
  ],
};

// ======================================================================== CAPÍTULO III
const ROTA_JUDAS = [
  { para: [[9, 16], [9, 14]], olhar: true },
  { para: [[3, 14], [3, 11]], olhar: true },
  { para: [[9, 11], [9, 9], [16, 9]], olhar: true },
  { para: [[16, 6], [11, 6]], olhar: true },
  { para: [[11, 4], [11, 3]], olhar: false },
];

const cap3 = {
  id: 'moedas',
  conto: {
    numero: 'III', titulo: 'Trinta Moedas', ref: 'Mateus 26:14–16 · Lucas 22:3–6',
    texto: 'Ao cair da tarde, no mercado da cidade baixa, um dos Doze se afastou dos outros sem dizer para onde ia. Judas Iscariotes, o que guardava a bolsa. Você tem o nome dele numa carta — ou na memória. Agora precisa ver com os próprios olhos.',
  },
  ambiente: 'tarde',
  piso: 'calcario',
  corParede: 'calcario',
  corFacho: 'osso',
  mapa: [
    '#########X#########',
    '#CCCC....,....CCCC#',
    '#CCC.....,.....CCC#',
    '#C...M...,...M...C#',
    '#C.......,.......C#',
    '#CC..J...,...J..CC#',
    '#C.......,.......C#',
    '#C..CC...,...CC..C#',
    '#C..CC...,...CC..C#',
    '#........,........#',
    '#.M..M...,...M..M.#',
    '#........,........#',
    '#CC.CCC..,..CCC.CC#',
    '#CC.CCC..,..CCC.CC#',
    '#........,....W...#',
    '#.M.....,,,.....M.#',
    '#.J.....,,,.......#',
    '#CC.CC..,,,..CC.CC#',
    '#CC.CC..,,,..CC.CC#',
    '#.......,,,.......#',
    '#..T....,,,....T..#',
    '#.......,P,.......#',
    '#.......,,,.......#',
    '###################',
  ],
  atores: {
    judas: { cel: [9, 19], ang: N, guarda: { grupo: 'judas', vigia: true, alcance: 9, fov: 80 } },
    sacerdote: { cel: [12, 2], ang: O },
    gm: { elenco: 'guardaTemplo', cel: [10, 2], ang: 0, guarda: { grupo: 'encontro', ativo: false } },
    e1: { elenco: 'guardaTemplo', cel: [5, 9], ang: L, visivel: false, guarda: { grupo: 'emboscada' } },
    e2: { elenco: 'guardaTemplo', cel: [13, 9], ang: O, visivel: false, guarda: { grupo: 'emboscada' } },
    e3: { elenco: 'guardaTemplo', cel: [9, 4], ang: 0, visivel: false, guarda: { grupo: 'emboscadaExtra' } },
    m1: { cel: [3, 15], ang: L, povo: 0 },
    m2: { cel: [15, 15], ang: O, povo: 1 },
    m3: { cel: [2, 9], ang: 0, povo: 2 },
    m4: { cel: [16, 11], ang: O, povo: 3 },
    m5: { cel: [6, 4], ang: 0, povo: 4 },
    m6: { cel: [14, 6], ang: O, povo: 5 },
  },
  etapas: [
    {
      id: 'seguir',
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: 'judas', dist: 12, pitch: 40, dur: 0 });
          J.foco('judas');
          await J.legenda('Então Satanás entrou em Judas, chamado Iscariotes, que era um dos Doze. E ele foi tratar com os chefes dos sacerdotes como o entregaria.', 'Lucas 22:3–4');
          J.camera({ alvo: 'jogador', dist: 14, pitch: 48, dur: 2 });
          await J.falar([['narrador', 'Siga Judas de longe. Quando ele parar e olhar para trás, esconda-se atrás das casas e bancas — ou fique agachado (FURTIVO) atrás de algo baixo.']]);
          J.foco('jogador');
        });
        J.regras({ cones: true, falhaAoSerVisto: 'Judas percebeu que estava sendo seguido.' });
        J.meta('Siga Judas sem ser visto', 'judas');
        const perdido = () => {
          if (J.dist('judas') > 17) J.falhar('Você perdeu Judas de vista.');
          return false;
        };
        for (const trecho of ROTA_JUDAS) {
          J.mover('judas', trecho.para, 1.3, { esperar: false });
          await J.esperarQue(() => perdido() || J.chegou('judas'));
          if (trecho.olhar) {
            J.vigiar('judas', true);
            const a = J.ator('judas');
            a.p.angAlvo = a.p.ang + Math.PI;
            await J.esperar(2.6);
            a.p.angAlvo = null;
            J.vigiar('judas', false);
            await J.esperar(0.3);
          }
        }
        J.meta('');
      },
    },
    {
      id: 'escutar',
      preparar: (J) => {
        J.posicionar('judas', [11, 3], N);
        J.olhar('judas', [12, 2]);
        J.regras({ cones: true, falhaAoSerVisto: 'Os homens do sacerdote viram você.' });
        J.guardas('encontro', true);
      },
      rodar: async (J) => {
        J.olhar('judas', [12, 2]);
        J.olhar('sacerdote', 'judas');
        J.meta('Escute a conversa atrás da banca (segure AÇÃO)', [13, 4]);
        await J.interagir([13, 4], 'Escutar', { segurar: 4, raio: 1.4 });
        await J.falar([
          ['judas', 'O que vocês me dão, se eu o entregar a vocês?'],
          ['sacerdote', 'Trinta moedas de prata. Contadas.'],
          ['narrador', 'O som das moedas caindo numa bolsa de couro.'],
          ['sacerdote', 'Avise-nos quando ele estiver longe do povo. À noite.'],
          ['judas', 'Depois da ceia. Ele costuma ir ao jardim, do outro lado do Cedrom.'],
        ]);
        J.pista('moedas', 'Judas aceitou trinta moedas de prata (Mt 26:15)');
        J.pista('jardim', 'O lugar: o jardim, do outro lado do Cedrom (Jo 18:1–2)');
      },
    },
    {
      id: 'confronto',
      preparar: (J) => { J.guardas('encontro', false); J.mostrar('gm', false); J.mostrar('sacerdote', false); J.posicionar('judas', [9, 9], 0); if (J.dist([9, 9]) > 14) J.posicionar('jogador', [9, 11], N); },
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: [11, 3], dist: 12, pitch: 45, dur: 0 });
          J.mover('sacerdote', [[10, 1], [9, 0]], 1.4, { esperar: false });
          J.mover('gm', [[9, 1], [9, 0]], 1.4, { esperar: false });
          await J.esperar(1.5);
          J.mostrar('sacerdote', false);
          J.mostrar('gm', false);
          J.mover('judas', [[11, 6], [9, 6], [9, 9]], 1.5, { esperar: false });
          J.camera({ alvo: 'jogador', dist: 13, pitch: 46, dur: 1.5 });
        });
        J.regras({});
        await J.objetivo('Alcance Judas', () => J.perto('judas', 2.4), { alvo: 'judas' });
        J.ator('judas').rota = [];
        J.olhar('judas', 'jogador');
        await J.falar([['judas', 'Você... estava me seguindo? Quem mandou você?']]);
        const r = await J.escolher('judas', 'A bolsa pesa na cintura dele.', [
          { texto: 'Devolva as moedas, Judas. Ainda há tempo.', valor: 'apelo' },
          { texto: 'Vou contar tudo a Pedro e aos outros.', valor: 'ameaca' },
          { texto: '(Não dizer nada e deixá-lo ir)', valor: 'silencio' },
        ], 'judas-confronto');
        if (r === 'apelo') {
          await J.falar([
            ['judas', 'Tempo? Ele mesmo diz que vai morrer. Que reino é esse que se deixa matar? Alguém tem que forçar a hora.'],
            ['voce', 'Ninguém força a hora dele. Mas você ainda pode escolher a sua.'],
            ['judas', '...Saia da minha frente.'],
          ]);
          J.flag('apeloJudas', true);
        } else if (r === 'ameaca') {
          await J.falar([['judas', 'Conte. Quem vai acreditar num estrangeiro com uma lanterna? Os sacerdotes vão gostar de saber de você.']]);
          J.flag('judasAvisado', true);
        } else {
          await J.falar([['narrador', 'Judas hesita, como se esperasse uma palavra. Ela não vem. Ele vai embora.']]);
          J.flag('silencioJudas', true);
        }
        J.olhar('judas', null);
        J.mover('judas', [[9, 6], [9, 1]], 1.6, { esperar: false });
        await J.esperar(1.2);
        J.mostrar('judas', false);
      },
    },
    {
      id: 'emboscada',
      preparar: (J) => { J.mostrar('judas', false); if (J.dist([9, 9]) > 10) J.posicionar('jogador', [9, 10], N); },
      rodar: async (J) => {
        const extra = J.flag('judasAvisado');
        await J.cena(async () => {
          J.mostrar('e1'); J.mostrar('e2');
          if (extra) J.mostrar('e3');
          J.camera({ alvo: 'jogador', dist: 12, pitch: 45, dur: 1 });
          await J.falar([
            ['e1', 'Ei, você! Os sacerdotes querem uma palavra com o estrangeiro da lanterna.'],
            ['narrador', 'AÇÃO golpeia, ESQUIVA desvia. Os golpes deles vêm depois de um braço erguido: esquive nesse instante. Você não mata ninguém — só os derruba.'],
          ]);
        });
        J.regras({ cones: true });
        J.alertarGrupo('emboscada');
        if (extra) J.alertarGrupo('emboscadaExtra');
        const total = extra ? 3 : 2;
        await J.objetivo('Derrube os capangas do sacerdote', () => J.caidos('emboscada') + J.caidos('emboscadaExtra') >= total, {
          contador: () => `${J.caidos('emboscada') + J.caidos('emboscadaExtra')}/${total}`,
        });
        J.abrirPortao();
        await J.objetivo('Saia do mercado', () => J.naSaida(), { alvo: [9, 0] });
      },
    },
  ],
};

// ======================================================================== CAPÍTULO IV
const cap4 = {
  id: 'cenaculo',
  conto: {
    numero: 'IV', titulo: 'O Cenáculo', ref: 'Marcos 14:12–26 · João 13',
    texto: 'No primeiro dia dos pães sem fermento, Jesus enviou Pedro e João: "Entrem na cidade e um homem carregando um cântaro de água virá ao encontro de vocês. Sigam-no." Você vai com eles. Esta é a última noite em que estarão todos juntos à mesma mesa.',
  },
  ambiente: 'tarde',
  piso: 'calcario',
  corParede: 'calcario',
  corFacho: 'osso',
  mapa: [
    '#################',
    '#.L...........L.#',
    '#...............#',
    '#....ttttttt....#',
    '#...............#',
    '#.L...........L.#',
    '#######...#######',
    '#CC...........CC#',
    '#C..J......J...C#',
    '#C.............C#',
    '#######...#######',
    '#...............#',
    '#.CC..M...M..CC.#',
    '#.CC.........CC.#',
    '#.......W.......#',
    '#..T.........T..#',
    '#.CC..M...M..CC.#',
    '#.CC.........CC.#',
    '#...............#',
    '#.......P.......#',
    '#...............#',
    '#################',
  ],
  deco: [
    { tipo: 'mesinha', cel: [13, 9] }, { tipo: 'pao', cel: [13, 9], y: 0.45, id: 'paoCozinha', interativo: true },
    { tipo: 'pao', cel: [7, 3], id: 'paoMesa' }, { tipo: 'calice', cel: [9, 3], id: 'calice' },
  ],
  atores: {
    pedro: { cel: [7, 18], ang: N },
    joao: { cel: [9, 18], ang: N },
    aguadeiro: { cel: [5, 14], ang: L },
    madalena: { cel: [3, 9], ang: L },
    serva: { cel: [12, 7], ang: 0 },
    jesus: { cel: [8, 2], ang: 0, visivel: false },
    judas: { cel: [10, 4], ang: N, visivel: false },
    tiago: { cel: [6, 2], ang: 0, visivel: false },
    d1: { cel: [5, 2], ang: 0, visivel: false, povo: 5, nome: 'André' },
    d2: { cel: [11, 2], ang: 0, visivel: false, povo: 2, nome: 'Tomé' },
    d3: { cel: [6, 4], ang: N, visivel: false, povo: 0, nome: 'Filipe' },
    d4: { cel: [8, 4], ang: N, visivel: false, povo: 7, nome: 'Bartolomeu' },
    mulheres1: { cel: [4, 7], ang: 0, povo: 1, nome: 'Joana' },
    mulheres2: { cel: [4, 13], ang: L, povo: 3, spec: { cantaro: true } },
    mulheres3: { cel: [12, 15], ang: O, povo: 6, spec: { cantaro: true } },
    morador1: { cel: [10, 11], ang: 0, povo: 4 },
  },
  etapas: [
    {
      id: 'cantaro',
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: [8, 16], dist: 16, pitch: 45, dur: 0 });
          await J.legenda('"Vão à cidade. Um homem carregando um cântaro de água virá ao encontro de vocês. Sigam-no."', 'Marcos 14:13');
          await J.falar([
            ['pedro', 'Um homem com um cântaro... Água é trabalho das mulheres. Vai ser fácil.'],
            ['joao', 'Então procure direito, Pedro, e não o primeiro cântaro que vir.'],
          ]);
        });
        J.seguir('pedro', 'jogador', 2.2);
        J.seguir('joao', 'jogador', 2.8);
        J.mover('aguadeiro', [[4, 15], [12, 15], [11, 13], [5, 13]], 0.9, { esperar: false });
        J.ator('aguadeiro').rotaLoop = [[4, 15], [12, 15], [11, 13], [5, 13]];
        J.meta('Encontre o homem que carrega um cântaro de água');
        await J.interagir('aguadeiro', 'Falar');
      },
    },
    {
      id: 'seguir',
      preparar: (J) => { J.seguir('pedro', 'jogador', 2.2); J.seguir('joao', 'jogador', 2.8); },
      rodar: async (J) => {
        J.ator('aguadeiro').rotaLoop = null;
        J.ator('aguadeiro').rota = [];
        J.olhar('aguadeiro', 'jogador');
        await J.falar([
          ['voce', 'O Mestre manda dizer: "Onde está a sala em que comerei a Páscoa com os meus discípulos?"'],
          ['aguadeiro', '...Então é para vocês. Venham. A sala de cima já está mobiliada.'],
        ]);
        J.olhar('aguadeiro', null);
        J.mover('aguadeiro', [[7, 13], [8, 11], [8, 9]], 1.1, { esperar: false });
        await J.objetivo('Siga o homem do cântaro', () => J.perto([8, 9], 2.2) && J.chegou('aguadeiro'), { alvo: 'aguadeiro' });
      },
    },
    {
      id: 'preparar',
      preparar: (J) => { J.posicionar('aguadeiro', [8, 9], 0); J.seguir('pedro', null); J.seguir('joao', null); J.posicionar('pedro', [6, 8], 0); J.posicionar('joao', [10, 8], 0); },
      rodar: async (J) => {
        J.seguir('pedro', null);
        J.seguir('joao', null);
        J.mover('pedro', [[6, 8]], 1.2, { esperar: false });
        J.mover('joao', [[10, 8]], 1.2, { esperar: false });
        J.deco('paoMesa', false);
        J.deco('calice', false);
        const lampioes = [0, 1, 2, 3].map((i) => ({
          alvo: () => J.lampiaoPos(i), rotulo: 'Acender', segurar: 0.9,
          rodar: async () => { J.acenderLampiao(i); },
        }));
        await J.tarefas([
          ...lampioes,
          { alvo: () => J.decoPos('paoCozinha'), rotulo: 'Pegar o pão', segurar: 0.6, rodar: async () => { J.deco('paoCozinha', false); J.flag('pao', true); } },
          { alvo: [11, 8], rotulo: 'Encher o cálice', segurar: 0.8, raio: 1.6, rodar: async () => { J.flag('vinho', true); } },
        ], 6, { texto: 'Prepare a sala: acenda as lamparinas, pegue o pão e o vinho' });
        J.meta('Ponha o pão e o vinho na mesa', [8, 3]);
        await J.interagir([8, 3], 'Pôr a mesa', { raio: 2.4 });
      },
    },
    {
      id: 'confianca',
      preparar: (J) => {
        for (let i = 0; i < 4; i++) J.acenderLampiao(i);
        J.posicionar('pedro', [6, 8], 0); J.posicionar('joao', [10, 8], 0);
        J.deco('paoCozinha', false);
      },
      rodar: async (J) => {
        J.deco('paoMesa', true);
        J.deco('calice', true);
        await J.tarefas([
          {
            alvo: 'pedro', rotulo: 'Falar',
            rodar: async () => {
              J.olhar('pedro', 'jogador');
              await J.falar([['pedro', 'Você fala como quem teme alguma coisa. Ninguém toca no Mestre enquanto eu estiver aqui. Tenho uma espada, sabia?']]);
              const op = [
                { texto: 'A força não vai bastar, Pedro. Fique acordado esta noite.', valor: 'vigiar' },
                { texto: 'Prometa que nunca vai abandoná-lo.', valor: 'prometer' },
              ];
              if (J.temPista('moedas')) op.push({ texto: 'Vi Judas receber trinta moedas dos sacerdotes.', valor: 'judas' });
              else op.push({ texto: 'Fique de olho em Judas.', valor: 'suspeita' });
              const r = await J.escolher('pedro', 'Pedro cruza os braços.', op, 'pedro-ceia');
              if (r === 'vigiar') { await J.falar([['pedro', 'Acordado? Sou pescador. Passo noites inteiras acordado no lago. ...Está bem. Vou vigiar.']]); J.confianca('pedro', 1); J.flag('pedroVigia', true); }
              if (r === 'prometer') { await J.falar([['pedro', 'Ainda que todos o abandonem, eu jamais o abandonarei! Nem que eu tenha de morrer com ele.']]); J.confianca('pedro', 1); J.flag('promessaPedro', true); }
              if (r === 'judas') { await J.falar([['pedro', 'Judas? Ele cuida da bolsa de todos nós... Se você viu, então que Deus nos ajude. Vou ficar perto do Mestre.']]); J.confianca('pedro', 2); J.flag('pedroSabe', true); }
              if (r === 'suspeita') { await J.falar([['pedro', 'Judas é um dos Doze. Cuidado com o que você diz de um irmão, estrangeiro.']]); J.confianca('pedro', -1); }
              J.olhar('pedro', null);
            },
          },
          {
            alvo: 'joao', rotulo: 'Falar',
            rodar: async () => {
              J.olhar('joao', 'jogador');
              await J.falar([['joao', 'Ele está diferente esta noite. Lavou os nossos pés, como um servo. Disse que devemos fazer o mesmo uns aos outros.']]);
              const r = await J.escolher('joao', 'João espera, sério.', [
                { texto: 'Aconteça o que acontecer, fique ao lado dele até o fim.', valor: 'fim' },
                { texto: 'Esteja pronto para fugir, João.', valor: 'fugir' },
              ], 'joao-ceia');
              if (r === 'fim') { await J.falar([['joao', 'Até o fim. Eu prometo — e eu cumpro o que prometo.']]); J.confianca('joao', 1); J.flag('pedidoJoao', true); }
              else await J.falar([['joao', 'Fugir? Para onde iríamos? Só ele tem palavras de vida eterna.']]);
              J.olhar('joao', null);
            },
          },
          {
            alvo: 'madalena', rotulo: 'Falar',
            rodar: async () => {
              J.olhar('madalena', 'jogador');
              await J.falar([['madalena', 'Joana, Susana e eu preparamos as ervas amargas. Ele nos deixa servir — ninguém mais deixava.']]);
              const r = await J.escolher('madalena', 'Ela segura o pano com força.', [
                { texto: 'Ele vai precisar de você nos dias que vêm. Não se afaste.', valor: 'ficar' },
                { texto: 'Volte para Magdala. Jerusalém vai ficar perigosa.', valor: 'voltar' },
              ], 'madalena-ceia');
              if (r === 'ficar') { await J.falar([['madalena', 'Não vou me afastar. Nem que eu tenha de ficar sozinha.']]); J.confianca('madalena', 1); J.flag('madalenaFica', true); }
              else await J.falar([['madalena', 'Eu não volto. Ele me tirou das trevas; não vou deixá-lo nelas.']]);
              J.olhar('madalena', null);
            },
          },
        ], 3, { texto: 'Converse com Pedro, João e Maria Madalena' });
      },
    },
    {
      id: 'ceia',
      preparar: (J) => { for (let i = 0; i < 4; i++) J.acenderLampiao(i); J.deco('paoCozinha', false); },
      rodar: async (J) => {
        await J.cena(async () => {
          J.deco('paoMesa', true);
          J.deco('calice', true);
          for (const id of ['jesus', 'judas', 'tiago', 'd1', 'd2', 'd3', 'd4']) J.mostrar(id);
          J.posicionar('pedro', [7, 4], N);
          J.posicionar('joao', [9, 2], 0);
          J.posicionar('jogador', [2, 3], L);
          for (const id of ['jesus', 'judas', 'tiago', 'd1', 'd2', 'd3', 'd4', 'pedro', 'joao']) J.pose(id, 'sentado');
          J.mostrar('madalena', false); J.mostrar('mulheres1', false); J.mostrar('serva', false); J.mostrar('aguadeiro', false);
          J.ambiente('noite', 2);
          J.camera({ alvo: [8, 3], dist: 11, pitch: 38, dur: 0 });
          J.foco('jesus');
          await J.legenda('Chegada a hora, pôs-se à mesa, e com ele os apóstolos.', 'Lucas 22:14');
          J.pose('jesus', 'abencoar');
          await J.falar([
            ['jesus', 'Desejei ardentemente comer esta Páscoa com vocês, antes do meu sofrimento.'],
            ['jesus', 'Isto é o meu corpo, que é dado por vocês. Façam isto em memória de mim.'],
            ['jesus', 'Este cálice é a nova aliança no meu sangue, derramado em favor de vocês.'],
          ]);
          J.pose('jesus', 'sentado');
          J.camera({ alvo: 'jesus', dist: 7, pitch: 30, dur: 2 });
          await J.falar([
            ['jesus', 'Em verdade lhes digo: um de vocês vai me trair.'],
            ['pedro', '(a João, em voz baixa) Pergunte a ele de quem está falando.'],
            ['joao', 'Senhor, quem é?'],
            ['jesus', 'É aquele a quem eu der este pedaço de pão, depois de molhá-lo.'],
          ]);
          J.olhar('jesus', 'judas');
          J.camera({ alvo: 'judas', dist: 6, pitch: 30, dur: 1.5 });
          await J.falar([['jesus', 'O que você vai fazer, faça depressa.']]);
          J.pose('judas', 'pe');
          J.mover('judas', [[10, 5], [8, 5], [8, 7]], 1.5, { esperar: false });
          J.camera({ alvo: [8, 5], dist: 10, pitch: 40, dur: 2 });
          await J.legenda('Ele, tendo recebido o pedaço de pão, saiu logo. E era noite.', 'João 13:30');
          J.mostrar('judas', false);
        });
        const r = await J.escolher('voce', 'Judas desaparece na escuridão. O que você faz?', [
          { texto: 'Seguir Judas na noite', valor: 'seguir' },
          { texto: 'Ficar com Jesus', valor: 'ficar' },
        ], 'ceia-escolha');
        if (r === 'seguir') {
          J.flag('seguiuJudas', true);
          await J.cena(async () => {
            J.ambiente('noite', 0);
            await J.legenda('Você o segue pelas ruas até a Fortaleza Antônia. Ele fala com um oficial romano e com os servos do Templo. Tochas são acesas. Você ouve o caminho: o vale do Cedrom, o jardim das oliveiras.');
          });
          J.pista('rotaPrisao', 'Você sabe por onde virão: pelo vale do Cedrom, com tochas');
        } else {
          J.flag('ficouComJesus', true);
          await J.cena(async () => {
            J.olhar('jesus', 'jogador');
            J.camera({ alvo: 'jesus', dist: 6, pitch: 28, dur: 1.5 });
            await J.falar([
              ['jesus', 'Não se perturbe o coração de vocês. Creiam em Deus; creiam também em mim.'],
              ['jesus', '(para você) Você veio de muito longe por minha causa. Eu sei. Fique em paz.'],
            ]);
          });
        }
        await J.cena(async () => {
          J.camera({ alvo: [8, 3], dist: 12, pitch: 42, dur: 1 });
          J.pose('jesus', 'pe');
          await J.falar([['jesus', 'Levantem-se. Vamos embora daqui.']]);
          await J.legenda('Tendo cantado um hino, saíram para o monte das Oliveiras.', 'Marcos 14:26');
        });
      },
    },
  ],
};

// ======================================================================== CAPÍTULO V
const cap5 = {
  id: 'getsemani',
  conto: {
    numero: 'V', titulo: 'Getsêmani', ref: 'Mateus 26:36–56 · João 18:1–11',
    texto: 'Do outro lado do vale do Cedrom há um jardim de oliveiras chamado Getsêmani — "lagar de azeite". Jesus ia ali muitas vezes com os discípulos, e Judas conhecia o lugar. Esta noite a lua de Páscoa está cheia. Lá embaixo, no vale, as primeiras tochas começam a se mover.',
  },
  ambiente: 'noite',
  piso: 'terra',
  corParede: 'calcario',
  mapa: [
    '###################',
    '#TT..T.......T..TT#',
    '#T.......B.......T#',
    '#..T...........T..#',
    '#.....T.....T.....#',
    '#T...............T#',
    '#..T...T...T...T..#',
    '#.................#',
    '#T..===.....===..T#',
    '#.................#',
    '#..T.........T....#',
    '#T......T.T......T#',
    '#.................#',
    '#..T..T.....T..T..#',
    '#.................#',
    '#T.T...........T.T#',
    '#........,........#',
    '#..T....,,,....T..#',
    '#.......,,,.......#',
    '#.T.....,,,.....T.#',
    '#.......,,,.......#',
    '#.......,P,.......#',
    '#.......,,,.......#',
    '###################',
  ],
  deco: [{ tipo: 'pedra', cel: [9, 3], dz: -0.6 }],
  atores: {
    jesus: { cel: [9, 18], ang: N },
    pedro: { cel: [8, 19], ang: N, spec: { item: 'espada' } },
    joao: { cel: [10, 19], ang: N },
    tiago: { cel: [9, 20], ang: N },
    d1: { cel: [5, 16], ang: 0, povo: 5, nome: 'André', pose: 'deitado' },
    d2: { cel: [13, 16], ang: 0, povo: 2, nome: 'Tomé', pose: 'deitado' },
    d3: { cel: [4, 14], ang: 0, povo: 0, nome: 'Filipe', pose: 'deitado' },
    b1: { elenco: 'guardaTemplo', cel: [3, 12], ang: L, guarda: { grupo: 'batedores', patrulha: [[3, 12], [15, 12]] } },
    b2: { elenco: 'guardaTemplo', cel: [5, 7], ang: 0, guarda: { grupo: 'batedores', patrulha: [[5, 7], [5, 14]] } },
    b3: { elenco: 'guardaTemplo', cel: [14, 7], ang: 0, guarda: { grupo: 'batedores', patrulha: [[14, 7], [14, 14]] } },
    b4: { elenco: 'guardaTemplo', cel: [9, 9], ang: 0, visivel: false, guarda: { grupo: 'batedoresExtra', patrulha: [[9, 9], [9, 15]] } },
    judas: { cel: [9, 22], ang: N, visivel: false },
    malco: { cel: [10, 22], ang: N, visivel: false },
    c1: { elenco: 'romano', cel: [7, 22], ang: N, visivel: false, guarda: { grupo: 'cerco' } },
    c2: { elenco: 'romano', cel: [11, 22], ang: N, visivel: false, guarda: { grupo: 'cerco' } },
    c3: { elenco: 'guardaTemplo', cel: [8, 22], ang: N, visivel: false, spec: { item: 'lanterna' }, guarda: { grupo: 'cerco' } },
    c4: { elenco: 'guardaTemplo', cel: [10, 21], ang: N, visivel: false, spec: { item: 'lanterna' }, guarda: { grupo: 'cerco' } },
    c5: { elenco: 'romano', cel: [6, 21], ang: N, visivel: false, guarda: { grupo: 'cercoExtra' } },
    c6: { elenco: 'romano', cel: [12, 21], ang: N, visivel: false, guarda: { grupo: 'cercoExtra' } },
  },
  etapas: [
    {
      id: 'oracao',
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: [9, 16], dist: 18, pitch: 48, dur: 0 });
          J.foco('jesus');
          await J.legenda('Então Jesus foi com eles a um lugar chamado Getsêmani.', 'Mateus 26:36');
          J.mover('jesus', [[9, 12], [9, 5]], 1.3, { esperar: false });
          J.mover('pedro', [[8, 12], [7, 9]], 1.3, { esperar: false });
          J.mover('joao', [[10, 12], [9, 9]], 1.3, { esperar: false });
          J.mover('tiago', [[9, 12], [11, 9]], 1.3, { esperar: false });
          J.camera({ alvo: [9, 9], dist: 15, pitch: 44, dur: 6, seguir: 'jesus' });
          await J.esperarQue(() => J.chegou('jesus') || J.pulando);
          J.olhar('jesus', 'pedro');
          await J.falar([['jesus', 'A minha alma está profundamente triste, até a morte. Fiquem aqui e vigiem comigo.']]);
          J.olhar('jesus', null);
          J.posicionar('jesus', [9, 4], N);
          J.pose('jesus', 'orar');
          J.camera({ alvo: [9, 4], dist: 9, pitch: 34, dur: 3 });
          await J.legenda('"Meu Pai, se possível, afaste de mim este cálice. Contudo, não seja como eu quero, mas como tu queres."', 'Mateus 26:39');
          for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, 'deitado');
          J.camera({ alvo: [9, 9], dist: 12, pitch: 46, dur: 2 });
          await J.legenda('Voltando, achou-os dormindo, porque os seus olhos estavam pesados.', 'Mateus 26:43');
          J.posicionar('jogador', [9, 11], N);
          J.foco('jogador');
        });
      },
    },
    {
      id: 'acordar',
      preparar: (J) => {
        J.posicionar('jesus', [9, 4], N); J.pose('jesus', 'orar');
        J.posicionar('pedro', [7, 9], 0); J.posicionar('joao', [9, 9], 0); J.posicionar('tiago', [11, 9], 0);
        for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, 'deitado');
      },
      rodar: async (J) => {
        const acordar = (id, fala) => ({
          alvo: id, rotulo: 'Acordar', segurar: 1.1,
          rodar: async () => { J.pose(id, 'sentado'); await J.falar([[id, fala]]); },
        });
        await J.tarefas([
          acordar('pedro', J.flag('pedroVigia') ? 'Eu prometi vigiar... e dormi. Não vai acontecer de novo.' : 'Hã? Eu só fechei os olhos um instante.'),
          acordar('joao', 'As tochas... você também viu as tochas lá embaixo no vale?'),
          acordar('tiago', 'O Mestre ainda está orando? Ele sua como se fosse sangue...'),
        ], 3, { texto: 'Acorde Pedro, João e Tiago' });
        const conf = J.estado.confianca.pedro + J.estado.confianca.joao;
        if (conf >= 2) {
          J.flag('discipulosAcordados', true);
          await J.falar([['pedro', 'Vamos ficar de pé. Você vigia o jardim; nós ficamos com ele.']]);
          for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, 'pe');
        } else {
          await J.falar([['narrador', 'Eles ainda não confiam em você o bastante para entender o perigo. Os olhos pesam de novo.']]);
          for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, 'deitado');
        }
      },
    },
    {
      id: 'batedores',
      preparar: (J) => {
        J.posicionar('jesus', [9, 4], N); J.pose('jesus', 'orar');
        for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, J.flag('discipulosAcordados') ? 'pe' : 'deitado');
        J.posicionar('pedro', [7, 9], N); J.posicionar('joao', [9, 9], N); J.posicionar('tiago', [11, 9], N);
      },
      rodar: async (J) => {
        const extra = J.flag('judasAvisado');
        const sabe = J.flag('seguiuJudas');
        J.guardas('batedores', true);
        if (extra) J.guardas('batedoresExtra', true);
        if (sabe) {
          J.derrubarSemContar('b3');
          J.mostrar('b3', false);
        }
        await J.falar([
          ['narrador', extra
            ? 'Judas avisou os sacerdotes sobre "o estrangeiro da lanterna". Há mais batedores do que deveria.'
            : 'Batedores do Templo sobem antes da tropa para vigiar o jardim.'],
          ...(sabe ? [['narrador', 'Você seguiu Judas e sabe por onde eles vêm. Chegou antes de um dos batedores.']] : []),
          ['narrador', 'Derrube-os por trás antes que a tropa chegue. Se for visto, terá de lutar.'],
        ]);
        J.regras({ cones: true });
        const total = 3 + (extra ? 1 : 0) - (sabe ? 1 : 0);
        await J.objetivo('Neutralize os batedores do Templo', () => J.caidos('batedores') + J.caidos('batedoresExtra') - (sabe ? 1 : 0) >= total, {
          contador: () => `${Math.max(0, J.caidos('batedores') + J.caidos('batedoresExtra') - (sabe ? 1 : 0))}/${total}`,
        });
      },
    },
    {
      id: 'prisao',
      preparar: (J) => {
        J.posicionar('jesus', [9, 5], 0); J.pose('jesus', 'pe');
        for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, 'pe');
        J.posicionar('pedro', [8, 7], 0); J.posicionar('joao', [10, 7], 0); J.posicionar('tiago', [12, 7], 0);
        for (const id of ['b1', 'b2', 'b3', 'b4']) J.mostrar(id, false);
      },
      rodar: async (J) => {
        await J.cena(async () => {
          J.pose('jesus', 'pe');
          J.posicionar('jesus', [9, 5], 0);
          for (const id of ['pedro', 'joao', 'tiago']) J.pose(id, 'pe');
          J.posicionar('pedro', [8, 7], 0); J.posicionar('joao', [10, 7], 0); J.posicionar('tiago', [12, 7], 0);
          J.posicionar('jogador', [6, 7], L);
          await J.falar([['jesus', 'Ainda estão dormindo e descansando? Chegou a hora. Levantem-se, vamos! Aquele que me trai está chegando.']]);
          for (const id of ['judas', 'malco', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6']) J.mostrar(id);
          J.camera({ alvo: [9, 18], dist: 16, pitch: 42, dur: 0 });
          J.foco('judas');
          await J.legenda('Judas chegou, e com ele uma multidão com espadas e varapaus, enviada pelos chefes dos sacerdotes.', 'Mateus 26:47');
          J.mover('judas', [[9, 12], [9, 7]], 1.6, { esperar: false });
          J.mover('malco', [[10, 12], [10, 9]], 1.6, { esperar: false });
          [['c1', [7, 10]], ['c2', [11, 10]], ['c3', [8, 10]], ['c4', [10, 10]], ['c5', [6, 11]], ['c6', [12, 11]]].forEach(([id, c]) => J.mover(id, [c], 1.6, { esperar: false }));
          J.camera({ alvo: [9, 8], dist: 13, pitch: 42, dur: 5 });
          await J.esperarQue(() => J.chegou('judas') || J.pulando);
          J.foco('jesus');
          J.olhar('judas', 'jesus');
          J.olhar('jesus', 'judas');
          await J.falar([['judas', 'Salve, Mestre!']]);
          J.pose('judas', 'abencoar');
          J.camera({ alvo: [9, 6], dist: 6, pitch: 26, dur: 1.5 });
          await J.falar([['jesus', 'Judas, com um beijo você trai o Filho do Homem?']]);
          J.pose('judas', 'pe');
          J.mover('judas', [[10, 9]], 1.2, { esperar: false });
          J.camera({ alvo: [9, 8], dist: 11, pitch: 38, dur: 1.5 });
          await J.falar([
            ['jesus', 'A quem vocês procuram?'],
            ['c1', 'A Jesus, o Nazareno.'],
            ['jesus', 'Sou eu.'],
          ]);
          for (const id of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) J.pose(id, 'caido');
          J.tremor(0.3, 0.6);
          await J.legenda('Quando ele disse "Sou eu", recuaram e caíram por terra.', 'João 18:6');
          for (const id of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) J.pose(id, 'pe');
          await J.esperar(1);
          J.olhar('pedro', 'malco');
          J.camera({ alvo: 'pedro', dist: 7, pitch: 30, dur: 1 });
          await J.falar([['narrador', 'Pedro leva a mão à espada. Malco, servo do sumo sacerdote, está bem na frente dele.']]);
        });
        const r = await J.escolher('voce', 'Pedro vai golpear.', [
          { texto: 'Segurar o braço de Pedro', valor: 'segurar' },
          { texto: 'Deixar Pedro agir', valor: 'deixar' },
        ], 'malco');
        await J.cena(async () => {
          if (r === 'segurar') {
            J.flag('malcoPoupado', true);
            J.pose('pedro', 'armar');
            await J.falar([['pedro', 'Solte-me! Eles vão levá-lo!']]);
            J.pose('pedro', 'pe');
            J.olhar('jesus', 'pedro');
            await J.falar([['jesus', 'Guarde a espada, Pedro. Não beberei eu o cálice que o Pai me deu?']]);
            J.confianca('pedro', -1);
          } else {
            J.flag('malcoCurado', true);
            J.pose('pedro', 'golpe');
            await J.esperar(0.3);
            J.pose('malco', 'ajoelhado');
            await J.legenda('Simão Pedro, que tinha uma espada, desembainhou-a e feriu o servo do sumo sacerdote, cortando-lhe a orelha direita. O nome do servo era Malco.', 'João 18:10');
            J.pose('pedro', 'pe');
            J.mover('jesus', [[10, 8]], 1, { esperar: true });
            J.pose('jesus', 'abencoar');
            await J.falar([['jesus', 'Basta!']]);
            await J.legenda('E, tocando-lhe a orelha, o curou.', 'Lucas 22:51');
            J.pose('jesus', 'pe');
            J.pose('malco', 'pe');
          }
          J.olhar('jesus', 'c1');
          await J.falar([['jesus', 'Se é a mim que vocês procuram, deixem ir estes.']]);
        });
        J.regras({ cones: true });
        const n = J.flag('discipulosAcordados') ? 2 : 4;
        J.alertarGrupo('cerco');
        if (!J.flag('discipulosAcordados')) J.alertarGrupo('cercoExtra');
        J.olhar('pedro', null); J.olhar('jesus', null);
        for (const id of ['pedro', 'joao', 'tiago', 'd1', 'd2', 'd3']) { J.pose(id, 'pe'); J.mover(id, [[2 + (id.length % 3), 20]], 2.6, { esperar: false }); }
        await J.objetivo('Cubra a fuga dos discípulos: derrube os soldados', () => J.caidos('cerco') + J.caidos('cercoExtra') >= n, {
          contador: () => `${J.caidos('cerco') + J.caidos('cercoExtra')}/${n}`,
        });
      },
    },
    {
      id: 'levado',
      rodar: async (J) => {
        await J.cena(async () => {
          for (const id of ['pedro', 'joao', 'tiago', 'd1', 'd2', 'd3']) J.mostrar(id, false);
          J.olhar('jesus', 'jogador');
          J.foco('jesus');
          J.camera({ alvo: 'jesus', dist: 7, pitch: 28, dur: 2 });
          await J.falar([['narrador', 'Ele olha para você. Não há medo no rosto dele. Há uma decisão.']]);
          J.olhar('jesus', null);
          for (const id of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) J.mostrar(id, false);
          J.mostrar('malco', false);
          J.mostrar('judas', false);
          J.mover('jesus', [[9, 12], [9, 21]], 1.1, { esperar: false });
          J.camera({ alvo: [9, 14], dist: 18, pitch: 50, dur: 6 });
          await J.legenda('Então todos os discípulos o abandonaram e fugiram.', 'Mateus 26:56');
          await J.falar([['voce', 'Ele não resistiu. Eu podia ter lutado com todos eles — e ele não deixou. Ele escolheu ir.']]);
        });
      },
    },
  ],
};

// ======================================================================== CAPÍTULO VI
const cap6 = {
  id: 'negacao',
  conto: {
    numero: 'VI', titulo: 'O Canto do Galo', ref: 'Lucas 22:54–62 · Marcos 14:55–59 · João 18:15–27',
    texto: 'Levaram Jesus à casa do sumo sacerdote. Pedro os seguia de longe. No pátio, acenderam uma fogueira, porque a noite estava fria. Lá dentro, procuram testemunhas contra ele — e não as encontram. Lá fora, alguém vai perguntar a Pedro se ele o conhece.',
  },
  ambiente: 'noite',
  piso: 'pedra',
  lampioesAcesos: true,
  mapa: [
    '#################',
    '#CCCCCC...CCCCCC#',
    '#C.....|.|.....C#',
    '#C.L.........L.C#',
    '#C.............C#',
    '#...|...F...|...#',
    '#...............#',
    '#.J....=.=....M.#',
    '#...|.......|...#',
    '#C.............C#',
    '#C.L.........L.C#',
    '#CCCCCCCXCCCCCCC#',
    '#.......,.......#',
    '#.CC....,....CC.#',
    '#.CC....,....CC.#',
    '#.......,.......#',
    '#..T....,....T..#',
    '#.......P.......#',
    '#...............#',
    '#################',
  ],
  deco: [{ tipo: 'mesinha', cel: [12, 13], dz: 1.4 }, { tipo: 'lanterna', cel: [12, 13], dz: 1.4, y: 0.85 }],
  atores: {
    jesus: { cel: [8, 2], ang: 0 },
    gj1: { elenco: 'guardaTemplo', cel: [7, 1], ang: 0, guarda: { grupo: 'escolta' } },
    gj2: { elenco: 'guardaTemplo', cel: [9, 1], ang: 0, guarda: { grupo: 'escolta' } },
    pedro: { cel: [8, 6], ang: N, pose: 'sentado' },
    servaFogo: { elenco: 'serva', cel: [7, 6], ang: L, nome: 'Criada' },
    homemFogo: { cel: [10, 6], ang: O, povo: 5, nome: 'Servo' },
    parente: { elenco: 'malco', cel: [9, 4], ang: 0, nome: 'Parente de Malco', spec: { veste: 'veste3' } },
    porteira: { elenco: 'serva', cel: [8, 12], ang: 0, nome: 'Porteira' },
    joao: { cel: [10, 12], ang: 0 },
    malco: { cel: [6, 12], ang: L, visivel: false },
    t1: { cel: [3, 4], ang: L, povo: 0, nome: 'Testemunha' },
    t2: { cel: [13, 4], ang: O, povo: 4, nome: 'Testemunha' },
    t3: { cel: [3, 8], ang: L, povo: 7, nome: 'Testemunha' },
    p1: { elenco: 'guardaTemplo', cel: [4, 3], ang: L, guarda: { grupo: 'portico', patrulha: [[4, 3], [12, 3]] } },
    p2: { elenco: 'guardaTemplo', cel: [11, 8], ang: N, guarda: { grupo: 'portico', patrulha: [[11, 8], [11, 4]] } },
  },
  etapas: [
    {
      id: 'entrar',
      rodar: async (J) => {
        const malco = J.flag('malcoCurado') || J.flag('malcoPoupado');
        if (malco) { J.mostrar('malco'); }
        await J.cena(async () => {
          J.camera({ alvo: [8, 6], dist: 22, pitch: 55, dur: 0 });
          await J.legenda('Pedro o seguia de longe. E, acendendo fogo no meio do pátio, sentaram-se juntos, e Pedro sentou-se entre eles.', 'Lucas 22:54–55');
          J.camera({ alvo: 'jogador', dist: 13, pitch: 46, dur: 2 });
        });
        if (malco) {
          await J.objetivo('Fale com o homem perto do portão', () => J.perto('malco', 2.3), { alvo: 'malco' });
          J.olhar('malco', 'jogador');
          if (J.flag('malcoCurado')) {
            await J.falar([
              ['malco', 'Você estava no jardim. Eu vi. Esta noite uma espada me feriu — e ele me tocou, e a minha orelha... está aqui. Inteira.'],
              ['malco', 'Eu sirvo ao sumo sacerdote. Mas não sei mais a quem sirvo. Entre. Eu falo com a porteira.'],
            ]);
          } else {
            await J.falar([
              ['malco', 'Você segurou o braço daquele pescador. Ele teria me matado. Você não me devia nada.'],
              ['malco', 'Entre. Eu falo com a porteira.'],
            ]);
          }
          J.olhar('malco', null);
          J.flag('entradaMalco', true);
        } else if (J.estado.confianca.joao >= 2) {
          await J.objetivo('Fale com João, perto do portão', () => J.perto('joao', 2.3), { alvo: 'joao' });
          J.olhar('joao', 'jogador');
          await J.falar([['joao', 'Eu sou conhecido do sumo sacerdote. Já fiz Pedro entrar. Venha — a porteira me conhece.']]);
          J.olhar('joao', null);
          J.flag('entradaJoao', true);
        } else {
          await J.objetivo('Fale com a porteira', () => J.perto('porteira', 2.3), { alvo: 'porteira' });
          J.olhar('porteira', 'jogador');
          await J.falar([['porteira', 'Ninguém entra a esta hora. A menos que traga lenha para o fogo — o pátio está gelado.']]);
          J.olhar('porteira', null);
        }
      },
    },
    {
      id: 'lenha',
      rodar: async (J) => {
        if (!J.flag('entradaMalco') && !J.flag('entradaJoao')) {
          J.meta('Pegue lenha para entrar', [12, 13]);
          await J.interagir([12, 13], 'Pegar lenha', { segurar: 1, raio: 2 });
          await J.objetivo('Leve a lenha à porteira', () => J.perto('porteira', 2.3), { alvo: 'porteira' });
          await J.falar([['porteira', 'Pode entrar. Ponha isso no fogo e não se meta onde não deve.']]);
          J.flag('entradaLenha', true);
        }
        J.mover('porteira', [[5, 12]], 1.2, { esperar: false });
        J.abrirPortao();
        await J.objetivo('Entre no pátio', () => J.jogador().pos.z < J.posDe([8, 10]).z + 0.8, { alvo: [8, 10] });
      },
    },
    {
      id: 'testemunhas',
      preparar: (J) => { J.abrirPortao(); J.posicionar('jogador', [8, 9], N); },
      rodar: async (J) => {
        await J.falar([['narrador', 'Os guardas do pórtico não deixam ninguém se aproximar do acusado. Fique fora das vistas deles. As testemunhas esperam a sua vez de falar.']]);
        J.regras({ cones: true, falhaAoSerVisto: 'Os guardas expulsaram você do pátio.' });
        J.guardas('portico', true);
        // as três negações acontecem enquanto você investiga (Lc 22:56–60)
        let t = 0;
        let negacoes = 0;
        const roteiroNegacao = [
          [22, () => { J.anunciar('servaFogo', 'Este também estava com ele!'); J.anunciar('pedro', 'Mulher, eu não o conheço.', 3.2); }],
          [44, () => { J.anunciar('homemFogo', 'Você também é um deles.'); J.anunciar('pedro', 'Homem, não sou.', 3.2); }],
          [66, () => { J.anunciar('parente', 'Não vi você no jardim com ele?'); J.anunciar('pedro', 'Não sei do que você está falando!', 3.2); }],
        ];
        J.emParalelo(() => {
          t += J._dt || 0;
          if (negacoes < 3 && t > roteiroNegacao[negacoes][0]) { roteiroNegacao[negacoes][1](); negacoes++; }
        });
        const depoimento = (id, fala) => ({
          alvo: id, rotulo: 'Ouvir',
          rodar: async () => { J.olhar(id, 'jogador'); await J.falar([[id, fala]]); J.olhar(id, null); },
        });
        await J.tarefas([
          depoimento('t1', 'Eu o ouvi dizer: "Destruirei este santuário feito por mãos humanas e em três dias construirei outro."'),
          depoimento('t2', 'Ele disse que derrubaria o Templo. Hoje mesmo. Com as próprias mãos. Foi ontem... ou na semana passada.'),
          depoimento('t3', 'Eu? Eu ouvi dizer que ele disse. Não ouvi ele dizer. Mas pagam bem para quem lembra.'),
        ], 3, { texto: 'Ouça as três testemunhas da acusação' });
        await J.falar([['voce', 'Nem assim o testemunho deles era coerente. Ninguém concorda com ninguém.']]);
        J.pista('contradicoes', 'As testemunhas se contradizem (Mc 14:56–59)');
        await J.esperarQue(() => negacoes >= 3);
        J.pararParalelo();
        await J.esperar(2.5);
      },
    },
    {
      id: 'galo',
      rodar: async (J) => {
        J.guardas('portico', false);
        await J.cena(async () => {
          J.som('galo');
          J.camera({ alvo: [8, 4], dist: 12, pitch: 38, dur: 0 });
          await J.legenda('E imediatamente, enquanto ele ainda falava, o galo cantou.', 'Lucas 22:60');
          J.olhar('jesus', 'pedro');
          J.foco('jesus');
          J.camera({ alvo: 'jesus', dist: 6, pitch: 24, dur: 2 });
          await J.legenda('O Senhor, voltando-se, olhou para Pedro.', 'Lucas 22:61');
          J.foco('pedro');
          J.pose('pedro', 'pe');
          J.camera({ alvo: 'pedro', dist: 6, pitch: 30, dur: 1.5 });
          await J.legenda('E Pedro lembrou-se da palavra do Senhor: "Antes que o galo cante hoje, você me negará três vezes."', 'Lucas 22:61');
          J.abrirPortao();
          J.mover('pedro', [[8, 9], [8, 12], [8, 16]], 2.4, { esperar: false });
          await J.legenda('E, saindo dali, chorou amargamente.', 'Lucas 22:62');
          J.foco('jogador');
        });
        J.posicionar('pedro', [8, 16], 0);
        J.pose('pedro', 'chorar');
        await J.objetivo('Encontre Pedro lá fora', () => J.perto('pedro', 2.2), { alvo: 'pedro' });
        const r = await J.escolher('pedro', 'Pedro não levanta os olhos. "Eu disse que nunca... Eu disse."', [
          { texto: 'Ele sabia, Pedro. E olhou para você com amor, não com raiva.', valor: 'consolo' },
          { texto: J.flag('promessaPedro') ? 'Você me prometeu que nunca o negaria.' : 'Você o abandonou.', valor: 'acusar' },
          { texto: '(Sentar ao lado dele em silêncio)', valor: 'silencio' },
        ], 'pedro-galo');
        if (r === 'consolo') {
          await J.falar([['pedro', 'Com amor... Ele olhou para mim assim. Como no lago, no primeiro dia.']]);
          J.flag('consolouPedro', true); J.confianca('pedro', 1);
        } else if (r === 'acusar') {
          await J.falar([['pedro', 'Eu sei. Eu sei! Acha que eu não sei?']]);
          J.flag('acusouPedro', true); J.confianca('pedro', -1);
        } else {
          J.pose('jogador', 'sentado');
          await J.falar([['narrador', 'Você se senta ao lado dele. Ninguém diz nada até o céu começar a clarear. Às vezes, isso basta.']]);
          J.pose('jogador', 'pe');
          J.flag('silencioPedro', true); J.confianca('pedro', 1);
        }
      },
    },
  ],
};

// ======================================================================== CAPÍTULO VII
const cap7 = {
  id: 'pilatos',
  conto: {
    numero: 'VII', titulo: 'Diante de Pilatos', ref: 'João 18:28–19:16 · Mateus 27:11–26',
    texto: 'De madrugada, levaram Jesus amarrado da casa de Caifás para o Pretório, o quartel do governador romano. Só Roma podia condenar alguém à morte. Pôncio Pilatos, prefeito da Judeia, não gostava de multidões — nem de ser incomodado na Páscoa. Você tem provas. Se conseguir chegar até ele.',
  },
  ambiente: 'dia',
  piso: 'calcario',
  corParede: 'calcario',
  corFacho: 'osso',
  mapa: [
    '###X###############',
    '#.......CCC.......#',
    '#..|..|.....|..|..#',
    '#.......,,,.......#',
    '#..|..|.....|..|..#',
    '#.................#',
    '#=======...=======#',
    '#.................#',
    '#.................#',
    '#.................#',
    '####.#######.######',
    '#CC...C...C...C..C#',
    '#C...............C#',
    '#C..M...J...M....C#',
    '#C...............C#',
    '#CCC...CCC...CCC.C#',
    '#.....,,,,,.......#',
    '#.C.C.,,,,,..W..C.#',
    '#.....,,,,,.......#',
    '#.....,,P,,.......#',
    '#.....,,,,,.......#',
    '#..T..,,,,,....T..#',
    '#.................#',
    '###################',
  ],
  deco: [
    { tipo: 'estrado', cel: [9, 2], dz: 0.6 },
    { tipo: 'trono', cel: [9, 2], dz: 0.4, y: 0.35, id: 'trono' },
    { tipo: 'bacia', cel: [11, 3], id: 'bacia' },
  ],
  atores: {
    pilatos: { cel: [9, 3], ang: 0 },
    jesus: { cel: [9, 5], ang: N },
    centuriao: { cel: [7, 4], ang: 0 },
    caifas: { cel: [6, 8], ang: N },
    sacerdote: { cel: [11, 8], ang: N },
    servaClaudia: { elenco: 'serva', cel: [15, 12], ang: O, nome: 'Serva de Cláudia Prócula', spec: { veste: 'linho', corCabeca: 'veste2' } },
    q1: { elenco: 'romano', cel: [3, 12], ang: L, guarda: { grupo: 'quartel', patrulha: [[3, 12], [10, 12]] } },
    q2: { elenco: 'romano', cel: [14, 14], ang: O, guarda: { grupo: 'quartel', patrulha: [[14, 14], [5, 14]] } },
    q3: { elenco: 'romano', cel: [8, 12], ang: 0, guarda: { grupo: 'quartel' } },
    q4: { elenco: 'romano', cel: [16, 16], ang: N, guarda: { grupo: 'quartel', patrulha: [[16, 16], [16, 11]] } },
    f1: { elenco: 'romano', cel: [5, 5], ang: 0, guarda: { grupo: 'pretorio' } },
    f2: { elenco: 'romano', cel: [13, 5], ang: 0, guarda: { grupo: 'pretorio' } },
    f3: { elenco: 'romano', cel: [12, 3], ang: 0, guarda: { grupo: 'pretorio' } },
    v1: { cel: [3, 8], ang: N, povo: 0 }, v2: { cel: [4, 9], ang: N, povo: 1 }, v3: { cel: [8, 9], ang: N, povo: 2 },
    v4: { cel: [10, 9], ang: N, povo: 3 }, v5: { cel: [13, 8], ang: N, povo: 4 }, v6: { cel: [15, 9], ang: N, povo: 5 },
    v7: { cel: [7, 7], ang: N, povo: 6 }, v8: { cel: [14, 7], ang: N, povo: 7 },
  },
  etapas: [
    {
      id: 'quartel',
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: [9, 4], dist: 18, pitch: 45, dur: 0 });
          J.foco('jesus');
          await J.legenda('Levaram Jesus da casa de Caifás para o Pretório. Era de manhã cedo.', 'João 18:28');
          J.camera({ alvo: 'jogador', dist: 15, pitch: 48, dur: 2.5 });
          J.foco('jogador');
          await J.falar([['narrador', 'Soldados romanos guardam o quartel. Aqui ninguém expulsa — prende. Se for visto, eles atacam. Dizem que a mulher do governador não dormiu esta noite.']]);
        });
        J.regras({ cones: true });
        J.guardas('quartel', true);
        await J.objetivo('Encontre a serva de Cláudia Prócula, no quartel', () => J.perto('servaClaudia', 2.3), { alvo: 'servaClaudia' });
        J.olhar('servaClaudia', 'jogador');
        await J.falar([
          ['servaClaudia', 'Você é o estrangeiro que anda com os galileus? Minha senhora, Cláudia, acordou chorando.'],
          ['servaClaudia', 'Ela mandou dizer ao governador: "Não se envolva com esse justo, porque hoje sofri muito em sonho por causa dele." Os sacerdotes não me deixam chegar perto. Você leva?'],
        ]);
        J.flag('mensagemClaudia', true);
        J.pista('claudia', 'Mensagem de Cláudia: "Não se envolva com esse justo" (Mt 27:19)');
        J.olhar('servaClaudia', null);
        await J.objetivo('Chegue à praça diante do tribunal', () => J.jogador().pos.z < J.posDe([9, 9]).z + 1, { alvo: [9, 8] });
      },
    },
    {
      id: 'audiencia',
      preparar: (J) => { J.guardas('quartel', false); J.posicionar('jogador', [9, 8], N); },
      rodar: async (J) => {
        J.guardas('quartel', false);
        await J.cena(async () => {
          J.posicionar('jogador', [9, 8], N);
          J.camera({ alvo: [9, 4], dist: 11, pitch: 34, dur: 0 });
          J.foco('pilatos');
          J.olhar('pilatos', 'jesus');
          await J.falar([
            ['pilatos', 'Você é o rei dos judeus?'],
            ['jesus', 'O meu reino não é deste mundo. Se fosse, os meus servos lutariam para que eu não fosse entregue.'],
            ['pilatos', 'Então você é rei?'],
            ['jesus', 'Você diz que eu sou rei. Eu nasci e vim ao mundo para isto: dar testemunho da verdade. Todo aquele que é da verdade ouve a minha voz.'],
            ['pilatos', 'O que é a verdade?'],
          ]);
          J.olhar('centuriao', 'jogador');
          await J.falar([['centuriao', 'Governador, há um estrangeiro que diz ter provas a favor do preso.']]);
          J.olhar('pilatos', 'jogador');
          J.mover('jogador', [[9, 6]], 1.3);
          J.camera({ alvo: [9, 5], dist: 8, pitch: 30, dur: 1.5 });
          await J.falar([['pilatos', 'Provas. Numa manhã de Páscoa. Fale, estrangeiro — depressa, antes que a multidão perca a paciência.']]);
        });
        const peso = { carta: 2, memoria: 1, testemunhas: 2, claudia: 2, apelo: 1 };
        const resposta = {
          carta: 'Uma carta do palácio de Caifás... "pelo preço combinado". Então compraram um dos dele. Interessante.',
          memoria: 'Você leu e decorou? Palavra de estrangeiro contra o sumo sacerdote. Mas é a mesma história que eu já desconfiava.',
          testemunhas: 'Nem as testemunhas deles concordam? Eu já sabia que o entregaram por inveja.',
          claudia: '(Pilatos empalidece) Cláudia... Ela nunca manda recados. Nunca.',
          apelo: 'Inocente. Todos dizem isso. Mas ele não diz nada — e isso me incomoda mais.',
        };
        const usados = new Set();
        let pontos = 0;
        for (let rodada = 0; rodada < 3; rodada++) {
          const op = [];
          if (J.flag('cartaLevada') && !usados.has('carta')) op.push({ texto: 'Mostrar a carta do sumo sacerdote', valor: 'carta' });
          if (J.flag('cartaMemorizada') && !usados.has('memoria')) op.push({ texto: 'Contar o que leu nas ordens de Caifás', valor: 'memoria' });
          if (J.temPista('contradicoes') && !usados.has('testemunhas')) op.push({ texto: 'As testemunhas se contradisseram na casa de Caifás', valor: 'testemunhas' });
          if (J.flag('mensagemClaudia') && !usados.has('claudia')) op.push({ texto: 'Entregar o recado de Cláudia, sua esposa', valor: 'claudia' });
          if (!usados.has('apelo')) op.push({ texto: 'Ele é inocente. O senhor sabe disso.', valor: 'apelo' });
          if (!op.length) break;
          const v = await J.escolher('pilatos', rodada === 0 ? 'Pilatos espera.' : 'Pilatos tamborila os dedos. "Mais alguma coisa?"', op, `pilatos-${rodada}`);
          usados.add(v);
          pontos += peso[v];
          await J.falar([['pilatos', resposta[v]]]);
        }
        if (pontos >= 4) {
          J.flag('pilatosConvencido', true);
          await J.falar([['pilatos', 'Não encontro nele crime algum. É costume eu soltar um preso na Páscoa. Vou soltá-lo.']]);
        } else {
          await J.falar([['pilatos', 'Isso não muda a multidão, estrangeiro. E é a multidão que decide se esta cidade arde hoje.']]);
        }
      },
    },
    {
      id: 'barrabas',
      rodar: async (J) => {
        await J.cena(async () => {
          J.posicionar('jogador', [5, 7], L);
          J.camera({ alvo: [9, 6], dist: 16, pitch: 42, dur: 0 });
          J.foco('pilatos');
          J.olhar('pilatos', [9, 9]);
          await J.falar([['pilatos', 'Quem vocês querem que eu solte: Barrabás, ou Jesus, chamado Cristo?']]);
          await J.legenda('Mas os chefes dos sacerdotes incitaram a multidão a pedir que soltasse antes Barrabás.', 'Marcos 15:11');
          for (const id of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']) J.pose(id, 'apontar');
          J.som('multidao');
          await J.falar([['v3', 'Barrabás! Solte Barrabás!']]);
          if (J.flag('pilatosConvencido')) await J.falar([['pilatos', 'Mas que mal ele fez?']]);
          await J.falar([['v5', 'Crucifica-o! Crucifica-o!']]);
          J.mover('pilatos', [[11, 3]], 1, { esperar: true });
          J.pose('pilatos', 'lavarMaos');
          J.camera({ alvo: 'pilatos', dist: 6, pitch: 28, dur: 1.5 });
          await J.legenda('Pilatos, vendo que nada conseguia, mas que o tumulto aumentava, tomou água e lavou as mãos diante da multidão.', 'Mateus 27:24');
          await J.falar([['pilatos', 'Estou inocente do sangue deste justo. A responsabilidade é de vocês.']]);
          J.pose('pilatos', 'pe');
          for (const id of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']) J.pose(id, 'pe');
          J.mover('jesus', [[9, 4], [12, 1]], 1, { esperar: false });
          J.olhar('centuriao', 'jogador');
          await J.falar([['caifas', 'Esse estrangeiro andava com os galileus! Prendam-no também!']]);
          J.mostrar('jesus', false);
          J.foco('jogador');
        });
        J.regras({ cones: true });
        J.abrirPortao();
        J.alertarGrupo('pretorio');
        await J.objetivo('Fuja pelo portão oeste', () => J.naSaida(), { alvo: [3, 0] });
      },
    },
  ],
};

// ======================================================================== CAPÍTULO VIII
const cap8 = {
  id: 'terceiroDia',
  conto: {
    numero: 'VIII', titulo: 'O Terceiro Dia', ref: 'Lucas 23:26–49 · João 19:25–30 · João 20:1–18',
    texto: 'Ele foi entregue para ser crucificado. Você não conseguiu impedir — ninguém conseguiria. Mas a história não termina no monte que chamam de Caveira. Termina num jardim, numa manhã de domingo, antes do sol nascer.',
  },
  ambiente: 'dia',
  piso: 'calcario',
  corParede: 'calcario',
  corFacho: 'osso',
  mapa: [
    '###################',
    '#,,,,,,,,#TT..G..T#',
    '#,,,,,,,,#T.......#',
    '#,,,,,,,,#..T...T.#',
    '#,,,,,,,,#........#',
    '#,,,,,,,,#T..T.T..#',
    '#,,,,,,,,#........#',
    '#,,,,,,,,...T.....#',
    '#####,,,#####.#####',
    '#C...,,,.C.....C..#',
    '#C...,,,.........C#',
    '#CC..,,,..CC..M..C#',
    '#C...,,,......J..C#',
    '#C..,,,.....CC...C#',
    '#CC.,,,.........CC#',
    '#C..,,,..M......C.#',
    '#...,,,,,,.......C#',
    '#C.....,,,,,...C..#',
    '#C.T.....,,,....C.#',
    '#CC......,,,.....C#',
    '#C.......,,,.....C#',
    '#C..T....,,,..T..C#',
    '#C.......,P,.....C#',
    '#C.......,,,.....C#',
    '#.......,,,,,.....#',
    '###################',
  ],
  deco: [
    { tipo: 'cruz', cel: [3, 2] }, { tipo: 'cruz', cel: [5, 1], dz: 0.6, escala: 1.1 }, { tipo: 'cruz', cel: [7, 2] },
    { tipo: 'trave', cel: [9, 19], y: 1.9, id: 'trave' },
    { tipo: 'manto', cel: [14, 2], dz: -0.3, id: 'lencois' },
  ],
  atores: {
    jesus: { cel: [10, 18], ang: N },
    simao: { cel: [9, 18], ang: N, pose: 'carregar' },
    r1: { elenco: 'romano', cel: [10, 17], ang: N, guarda: { grupo: 'escolta' } },
    r2: { elenco: 'centuriao', cel: [11, 19], ang: N, guarda: { grupo: 'escolta' } },
    w1: { elenco: 'serva', cel: [7, 17], ang: L, nome: 'Mulher de Jerusalém', pose: 'chorar' },
    w2: { cel: [12, 16], ang: O, povo: 3, nome: 'Mulher de Jerusalém', pose: 'chorar' },
    v1: { cel: [3, 12], ang: L, povo: 0 }, v2: { cel: [8, 13], ang: O, povo: 2 }, v3: { cel: [2, 16], ang: L, povo: 4 },
    v4: { cel: [14, 14], ang: O, povo: 5 }, v5: { cel: [8, 10], ang: O, povo: 7 }, v6: { cel: [3, 9], ang: L, povo: 6 },
    maria: { cel: [4, 5], ang: N },
    joao: { cel: [5, 5], ang: N },
    madalena: { cel: [3, 5], ang: N },
    centuriao: { cel: [7, 4], ang: N },
    sg1: { elenco: 'romano', cel: [11, 3], ang: 0, visivel: false, guarda: { grupo: 'sepulcro' } },
    sg2: { elenco: 'romano', cel: [17, 3], ang: O, visivel: false, guarda: { grupo: 'sepulcro', patrulha: [[17, 3], [17, 6]] } },
    sg3: { elenco: 'romano', cel: [14, 6], ang: 0, visivel: false, guarda: { grupo: 'sepulcro', patrulha: [[11, 6], [17, 6]] } },
  },
  etapas: [
    {
      id: 'via',
      rodar: async (J) => {
        J.anexar('trave', 'simao', [0, 1.62, 0.12]);
        await J.cena(async () => {
          J.camera({ alvo: [10, 18], dist: 12, pitch: 38, dur: 0 });
          J.foco('jesus');
          await J.legenda('Obrigaram um certo Simão de Cirene, que vinha do campo, a carregar a cruz.', 'Marcos 15:21');
          J.olhar('jesus', 'w1');
          await J.falar([['jesus', 'Filhas de Jerusalém, não chorem por mim. Chorem por vocês mesmas e por seus filhos.']]);
          J.olhar('jesus', null);
          J.foco('jogador');
        });
        const caminho = [[10, 16], [6, 16], [5, 13], [6, 9], [6, 7]];
        J.mover('jesus', caminho, 0.75, { esperar: false });
        J.mover('simao', caminho.map(([c, r]) => [c - 1, r + 1]), 0.75, { esperar: false });
        J.mover('r1', caminho.map(([c, r]) => [c, r - 1]), 0.75, { esperar: false });
        J.mover('r2', caminho.map(([c, r]) => [c + 1, r + 1]), 0.75, { esperar: false });
        await J.objetivo('Siga pela multidão até o Gólgota', () => J.perto([6, 8], 2.2), { alvo: [6, 8] });
      },
    },
    {
      id: 'cruz',
      rodar: async (J) => {
        await J.cena(async () => {
          for (const id of ['jesus', 'simao', 'r1', 'r2', 'w1', 'w2']) J.mostrar(id, false);
          J.deco('trave', false);
          J.posicionar('jogador', [6, 6], N);
          J.camera({ alvo: [5, 3], dist: 20, pitch: 30, dur: 0 });
          await J.legenda('Chegando ao lugar chamado Caveira, ali o crucificaram, e também aos malfeitores, um à direita e outro à esquerda.', 'Lucas 23:33');
          await J.legenda('"Pai, perdoa-lhes, porque não sabem o que fazem."', 'Lucas 23:34');
          J.ambiente('trevas', 6);
          await J.legenda('Era já quase a hora sexta, e houve trevas sobre toda a terra até a hora nona.', 'Lucas 23:44');
          J.camera({ alvo: [4, 5], dist: 9, pitch: 28, dur: 3 });
          J.foco('maria');
          await J.legenda('"Mulher, eis aí o seu filho." E ao discípulo: "Eis aí a sua mãe."', 'João 19:26–27');
          J.olhar('joao', 'maria');
          J.olhar('maria', 'joao');
          if (J.flag('pedidoJoao')) await J.falar([['joao', '(baixinho, para você) Até o fim. Eu prometi.']]);
          J.camera({ alvo: [5, 2], dist: 16, pitch: 22, dur: 3 });
          await J.legenda('"Está consumado." E, inclinando a cabeça, entregou o espírito.', 'João 19:30');
          J.tremor(0.7, 2.5);
          J.som('terremoto');
          J.lanterna(0);
          await J.legenda('A terra tremeu e as rochas se partiram.', 'Mateus 27:51');
          J.olhar('centuriao', [5, 1]);
          await J.falar([['centuriao', 'Verdadeiramente este homem era o Filho de Deus.']]);
          await J.falar([['narrador', 'A Lâmpada do Tempo se apaga na sua mão. Você atravessou séculos para impedir isto. E não pôde.']]);
          J.pose('madalena', 'chorar');
          await J.legenda('No sábado, descansaram, conforme o mandamento.', 'Lucas 23:56');
        });
      },
    },
    {
      id: 'madrugada',
      preparar: (J) => {
        for (const id of ['jesus', 'simao', 'r1', 'r2', 'w1', 'w2', 'maria', 'joao', 'centuriao', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6']) J.mostrar(id, false);
        J.deco('trave', false);
        J.lanterna(0.25);
        J.ambiente('aurora', 0);
        J.posicionar('jogador', [11, 7], N);
        J.posicionar('madalena', [10, 7], N);
        J.pose('madalena', 'pe');
        for (const id of ['sg1', 'sg2', 'sg3']) J.mostrar(id);
      },
      rodar: async (J) => {
        await J.cena(async () => {
          J.camera({ alvo: [14, 3], dist: 16, pitch: 44, dur: 0 });
          await J.legenda('No primeiro dia da semana, Maria Madalena foi ao sepulcro de madrugada, sendo ainda escuro.', 'João 20:1');
          await J.falar([
            ['madalena', 'Você ainda está aqui. A sua lâmpada se apagou também... Venha comigo. Puseram soldados no túmulo, e uma pedra enorme.'],
            ['narrador', 'Leve Maria Madalena até o sepulcro sem que a guarda os veja. Ela segue você.'],
          ]);
          J.camera({ alvo: 'jogador', dist: 13, pitch: 46, dur: 1.5 });
        });
        J.seguir('madalena', 'jogador', 1.6);
        J.guardas('sepulcro', true);
        J.regras({ cones: true, falhaAoSerVisto: 'Os soldados da guarda viram vocês.' });
        await J.objetivo('Leve Maria Madalena ao sepulcro', () => J.perto([14, 2], 2.4), { alvo: [14, 2] });
      },
    },
    {
      id: 'ressurreicao',
      rodar: async (J) => {
        J.seguir('madalena', null);
        await J.cena(async () => {
          J.camera({ alvo: [14, 2], dist: 12, pitch: 36, dur: 0 });
          J.tremor(0.8, 2.5);
          J.som('terremoto');
          await J.legenda('E houve um grande terremoto, porque um anjo do Senhor desceu do céu e removeu a pedra.', 'Mateus 28:2');
          J.abrirSepulcro();
          J.ambiente('alvorada', 4);
          for (const id of ['sg1', 'sg2', 'sg3']) J.derrubarSemContar(id);
          await J.legenda('Os guardas tremeram de medo e ficaram como mortos.', 'Mateus 28:4');
          J.posicionar('madalena', [14, 3], N);
          J.posicionar('jogador', [12, 4], L);
          await J.falar([['madalena', 'Está vazio. Só os lençóis... Levaram o meu Senhor, e não sei onde o puseram.']]);
          J.pose('madalena', 'chorar');
          J.mostrar('jesus');
          J.posicionar('jesus', [16, 4], O);
          J.foco('jesus');
          J.camera({ alvo: [15, 4], dist: 7, pitch: 24, dur: 2 });
          await J.falar([
            ['jesus', 'Mulher, por que você está chorando? A quem você procura?'],
            ['madalena', 'Senhor, se foi você que o levou, diga-me onde o pôs, e eu o levarei.'],
            ['jesus', 'Maria!'],
          ]);
          J.pose('madalena', 'pe');
          J.olhar('madalena', 'jesus');
          await J.falar([
            ['madalena', 'Rabôni! — Mestre!'],
            ['jesus', 'Vá aos meus irmãos e diga-lhes: subo para o meu Pai e Pai de vocês, para o meu Deus e Deus de vocês.'],
          ]);
          J.mover('madalena', [[13, 6], [13, 8]], 2.6, { esperar: false });
          await J.legenda('Maria Madalena foi e anunciou aos discípulos: "Vi o Senhor!"', 'João 20:18');
          J.mostrar('madalena', false);
          J.olhar('jesus', 'jogador');
          J.olhar('jogador', 'jesus');
          J.camera({ alvo: [14, 4], dist: 6, pitch: 22, dur: 2 });
          await J.falar([['jesus', 'E você. Atravessou os séculos para me salvar.']]);
        });
        const r = await J.escolher('voce', 'Ele espera, em paz.', [
          { texto: 'Eu falhei. Não consegui impedir nada.', valor: 'falhei' },
          { texto: 'Por que não me deixou impedir?', valor: 'porque' },
          { texto: '(Ajoelhar-se)', valor: 'ajoelhar' },
        ], 'final');
        await J.cena(async () => {
          if (r === 'falhei') await J.falar([['jesus', 'Você não falhou. Ninguém tirou a minha vida; eu a dei por vontade própria.']]);
          else if (r === 'porque') await J.falar([['jesus', 'Porque foi para isto que eu vim. Não para ser salvo — para buscar e salvar o que estava perdido.']]);
          else { J.pose('jogador', 'ajoelhado'); await J.falar([['jesus', 'Levante-se. Não tenha medo.']]); J.pose('jogador', 'pe'); }
          J.pose('jesus', 'abencoar');
          await J.falar([['jesus', 'Você veio me salvar. Mas fui eu quem veio salvar você.']]);
          J.lanterna(1.6);
          J.som('vitoria');
          await J.legenda('A Lâmpada do Tempo volta a arder na sua mão — com uma luz que não é sua.');
          await J.falar([['jesus', 'Volte. E conte o que você viu.']]);
        });
      },
    },
  ],
};

export const HISTORIA = [cap1, cap2, cap3, cap4, cap5, cap6, cap7, cap8];

/** Epílogo: as consequências das escolhas do jogador. */
export function epilogo(e) {
  const f = e.flags;
  const c = e.confianca;
  const linhas = [];
  if (f.consolouPedro || f.silencioPedro) linhas.push(['Pedro', 'Chorou amargamente — mas não ficou sozinho. Dias depois, à beira do mar da Galileia, ouviria três vezes: "Apascenta as minhas ovelhas" (Jo 21:15–17).']);
  else if (f.acusouPedro) linhas.push(['Pedro', 'Carregou a culpa sozinho por dias, até que o próprio Mestre o restaurou à beira do mar (Jo 21:15–17).']);
  else linhas.push(['Pedro', 'Negou três vezes e chorou. Foi restaurado pelo próprio Mestre (Jo 21:15–17).']);
  linhas.push(['João', f.pedidoJoao
    ? 'Cumpriu o que prometeu a você: ficou ao pé da cruz e levou Maria para a sua casa (Jo 19:27).'
    : 'Foi o único dos Doze ao pé da cruz, e recebeu Maria como mãe (Jo 19:26–27).']);
  linhas.push(['Maria Madalena', `Foi a primeira a ver o Ressuscitado e a anunciar: "Vi o Senhor!" (Jo 20:18).${c.madalena >= 2 ? ' Nunca esqueceu o viajante da lanterna.' : ''}`]);
  if (f.apeloJudas) linhas.push(['Judas', 'Lembrou-se das suas palavras. Arrependido, devolveu as trinta moedas aos sacerdotes: "Pequei, traindo sangue inocente" (Mt 27:3–4).']);
  else linhas.push(['Judas', 'Devolveu as moedas, tarde demais para desfazer o que fez (Mt 27:3).']);
  if (f.malcoCurado) linhas.push(['Malco', 'Nunca mais duvidou do que sentiu no jardim, quando aquela mão tocou a sua ferida (Lc 22:51).']);
  else if (f.malcoPoupado) linhas.push(['Malco', 'Voltou para casa inteiro naquela noite — por causa de um estrangeiro que segurou o braço de Pedro.']);
  linhas.push(['Pôncio Pilatos', f.pilatosConvencido
    ? 'Mandou escrever na cruz "Jesus Nazareno, Rei dos Judeus" e recusou-se a mudar: "O que escrevi, escrevi" (Jo 19:22).'
    : 'Lavou as mãos diante da multidão. A água não lavou a memória (Mt 27:24).']);
  return linhas;
}
