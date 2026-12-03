#!/usr/bin/env python3
"""
Gera public/jogo/assets/humanos/humanos.glb: o elenco em corpos humanos realistas.

Fonte dos corpos: dados do MakeHuman (malha base, alvos de forma, esqueleto, peles, olhos,
sobrancelhas, cílios e cabelos), dedicados ao domínio público (CC0 1.0) pela comunidade
MakeHuman em 2020, no formato do pacote npm `ara3d-data` (só os dados; nenhum código dele
é executado aqui).

O esqueleto gerado tem exatamente os 17 ossos (mesmos nomes e hierarquia) dos modelos
"People" fornecidos (assets/personagens/*.glb). Cada osso recebe, em repouso, a rotação que
leva a direção do osso do MakeHuman à direção do osso equivalente do modelo fornecido; com
isso as animações Idle/Walk/Run dos modelos fornecidos tocam nestes corpos sem conversão
(as rotações locais valem iguais), e os braços/pernas seguem as mesmas direções.

Barba: casca de fios (duas camadas) sobre a região da barba do rosto, com textura gerada aqui.

Uso:
  python3 scripts/gerar-humanos.py <pasta assets do ara3d-data> <glb de referência dos ossos> <saída.glb>
"""
import gzip
import io
import json
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

# ---------------------------------------------------------------------------- leitura dos dados

def ler_pack(caminho):
    d = open(caminho, 'rb').read()
    if d[:2] == b'\x1f\x8b':
        d = gzip.decompress(d)
    assert d[:4] == b'MHP1', caminho
    n = struct.unpack('<I', d[4:8])[0]
    meta = json.loads(d[8:8 + n])
    off = 8 + n
    arrs = {}
    for a in meta['arrays']:
        tipo = {'Float32Array': np.float32, 'Uint32Array': np.uint32, 'Uint16Array': np.uint16,
                'Int16Array': np.int16, 'Uint8Array': np.uint8}[a['type']]
        arrs[a['name']] = np.frombuffer(d, dtype=tipo, count=a['length'], offset=off + a['offset'])
    return meta['meta'], arrs


class Dados:
    def __init__(self, pasta):
        self.pasta = pasta.rstrip('/') + '/'
        self.meta, a = ler_pack(self.pasta + 'base.pack')
        self.base = a['positions'].reshape(-1, 3).astype(np.float64)
        self.n = len(self.base)
        self.wOff, self.wBone, self.wVal = a['wOff'], a['wBone'], a['wVal']
        self.regioes = a['regions']
        self.ossos = self.meta['bones']
        self.juntas = self.meta['joints']
        tm, ta = ler_pack(self.pasta + 'targets.pack')
        self.alvos = tm['targets']
        self.t_idx = ta['idx']
        dec = lambda lo, hi: ((hi.astype(np.uint16) << 8) | lo.astype(np.uint16)).view(np.int16)
        self.t_x = dec(ta['xlo'], ta['xhi'])
        self.t_y = dec(ta['ylo'], ta['yhi'])
        self.t_z = dec(ta['zlo'], ta['zhi'])
        self.catalogo = json.load(open(self.pasta + 'catalog.json'))

    def alvo(self, nome):
        o, c, esc = self.alvos[nome]
        idx = np.cumsum(self.t_idx[o:o + c].astype(np.int64))  # índices gravados como diferenças
        # deslocamentos também gravados como diferenças entre entradas consecutivas
        d = np.cumsum(np.stack([self.t_x[o:o + c], self.t_y[o:o + c], self.t_z[o:o + c]], 1).astype(np.int64), 0) * esc
        return idx, d

    def proxy(self, nome):
        meta, a = ler_pack(self.pasta + 'proxies/' + nome + '.pack')
        n = meta['vertexCount']
        return {
            'meta': meta, 'refs': a['refs'].reshape(n, 3).astype(np.int64), 'w': a['weights'].reshape(n, 3).astype(np.float64),
            'off': a['offsets'].reshape(n, 3).astype(np.float64), 'fs': a['faceSizes'], 'fv': a['faceVerts'].reshape(-1, 4).astype(np.int64),
            'fu': a['faceUVs'].reshape(-1, 4).astype(np.int64), 'uv': a['uvs'].reshape(-1, 2).astype(np.float64),
        }

    def junta(self, V, nome):
        return V[self.juntas[nome]].mean(0)

# ---------------------------------------------------------------------------- forma do corpo (macros do MakeHuman)

def anos_para_idade(anos):
    if anos <= 11:
        return max(0.0, (anos - 1) / 10 * 0.1875)
    if anos <= 25:
        return 0.1875 + (anos - 11) / 14 * 0.3125
    return min(1.0, 0.5 + (anos - 25) / 65 * 0.5)


def pesos_macro(p):
    g = p['genero']
    idade = anos_para_idade(p['anos'])
    gen = {'female': 1 - g, 'male': g}
    if idade < 0.5:
        jovem = max(0.0, (idade - 0.1875) * 3.2)
        crianca = max(0.0, min(1.0, 5.333 * idade) - jovem)
        ida = {'child': crianca, 'young': jovem, 'old': 0.0}
        bebe = max(0.0, 1 - idade * 5.333)
        ida['child'] += bebe  # não há alvos de bebê no pacote: conta como criança
    else:
        velho = max(0.0, idade * 2 - 1)
        ida = {'child': 0.0, 'young': 1 - velho, 'old': velho}

    def tres(v, nomes):
        if v < 0.5:
            mn = max(0.0, 1 - v * 2)
            return {nomes[0]: mn, nomes[1]: 1 - mn, nomes[2]: 0.0}
        mx = max(0.0, v * 2 - 1)
        return {nomes[0]: 0.0, nomes[1]: 1 - mx, nomes[2]: mx}

    mus = tres(p['musculo'], ['minmuscle', 'averagemuscle', 'maxmuscle'])
    pes = tres(p['peso'], ['minweight', 'averageweight', 'maxweight'])
    alt = {'minheight': max(0.0, 1 - p['altura'] * 2), 'maxheight': max(0.0, p['altura'] * 2 - 1)}
    pro = {'uncommonproportions': max(0.0, 1 - p['proporcao'] * 2), 'idealproportions': max(0.0, p['proporcao'] * 2 - 1)}
    raca = {k: p[k] for k in ('african', 'asian', 'caucasian')}
    s = sum(raca.values()) or 1
    raca = {k: v / s for k, v in raca.items()}
    w = {}
    for gk, gv in gen.items():
        for ak, av in ida.items():
            if gv * av < 1e-6:
                continue
            for rk, rv in raca.items():
                w[f'macrodetails/{rk}-{gk}-{ak}'] = rv * gv * av
            for mk, mv in mus.items():
                for pk, pv in pes.items():
                    base = gv * av * mv * pv
                    if base < 1e-6:
                        continue
                    w[f'macrodetails/universal-{gk}-{ak}-{mk}-{pk}'] = base
                    for hk, hv in alt.items():
                        w[f'macrodetails/height/{gk}-{ak}-{mk}-{pk}-{hk}'] = base * hv
                    for qk, qv in pro.items():
                        w[f'macrodetails/proportions/{gk}-{ak}-{mk}-{pk}-{qk}'] = base * qv
    return w


def morfar(D, p):
    V = D.base.copy()
    pesos = pesos_macro(p)
    for nome, peso in list(pesos.items()) + list(p.get('detalhes', {}).items()):
        if nome not in D.alvos:
            if abs(peso) > 0.01 and not nome.startswith('macrodetails'):
                print('  aviso: alvo inexistente', nome)
            continue
        if abs(peso) < 1e-5:
            continue
        idx, d = D.alvo(nome)
        np.add.at(V, idx, d * peso)
    return V

# ---------------------------------------------------------------------------- esqueleto no padrão dos modelos fornecidos

OSSOS_Q = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArm_L', 'LowerArm_L', 'Hand_L', 'UpperArm_R', 'LowerArm_R', 'Hand_R',
           'UpperLeg_L', 'LowerLeg_L', 'Foot_L', 'UpperLeg_R', 'LowerLeg_R', 'Foot_R']
PAI_Q = {'Spine': 'Hips', 'Chest': 'Spine', 'Neck': 'Chest', 'Head': 'Neck', 'UpperArm_L': 'Chest', 'LowerArm_L': 'UpperArm_L', 'Hand_L': 'LowerArm_L',
         'UpperArm_R': 'Chest', 'LowerArm_R': 'UpperArm_R', 'Hand_R': 'LowerArm_R', 'UpperLeg_L': 'Hips', 'LowerLeg_L': 'UpperLeg_L', 'Foot_L': 'LowerLeg_L',
         'UpperLeg_R': 'Hips', 'LowerLeg_R': 'UpperLeg_R', 'Foot_R': 'LowerLeg_R'}
FILHO_Q = {'Hips': 'Spine', 'Spine': 'Chest', 'Chest': 'Neck', 'Neck': 'Head', 'UpperArm_L': 'LowerArm_L', 'LowerArm_L': 'Hand_L',
           'UpperArm_R': 'LowerArm_R', 'LowerArm_R': 'Hand_R', 'UpperLeg_L': 'LowerLeg_L', 'LowerLeg_L': 'Foot_L', 'UpperLeg_R': 'LowerLeg_R', 'LowerLeg_R': 'Foot_R'}
# ossos do MakeHuman que viram cada osso do modelo (os demais herdam do ancestral)
MH_PARA_Q = {'root': 'Hips', 'spine05': 'Hips', 'pelvis.L': 'Hips', 'pelvis.R': 'Hips', 'spine04': 'Spine', 'spine03': 'Spine',
             'spine02': 'Chest', 'spine01': 'Chest', 'breast.L': 'Chest', 'breast.R': 'Chest', 'clavicle.L': 'Chest', 'clavicle.R': 'Chest',
             'neck01': 'Neck', 'neck02': 'Neck', 'neck03': 'Neck', 'head': 'Head'}
for L in ('L', 'R'):
    MH_PARA_Q.update({f'shoulder01.{L}': 'Chest', f'upperarm01.{L}': f'UpperArm_{L}', f'upperarm02.{L}': f'UpperArm_{L}',
                      f'lowerarm01.{L}': f'LowerArm_{L}', f'lowerarm02.{L}': f'LowerArm_{L}', f'wrist.{L}': f'Hand_{L}',
                      f'upperleg01.{L}': f'UpperLeg_{L}', f'upperleg02.{L}': f'UpperLeg_{L}', f'lowerleg01.{L}': f'LowerLeg_{L}',
                      f'lowerleg02.{L}': f'LowerLeg_{L}', f'foot.{L}': f'Foot_{L}'})
JUNTA_Q = {'Hips': 'spine05____head', 'Spine': 'spine03____head', 'Chest': 'spine01____head', 'Neck': 'neck01____head', 'Head': 'head____head'}
for L in ('L', 'R'):
    JUNTA_Q.update({f'UpperArm_{L}': f'upperarm01.{L}____head', f'LowerArm_{L}': f'lowerarm01.{L}____head', f'Hand_{L}': f'wrist.{L}____head',
                    f'UpperLeg_{L}': f'upperleg01.{L}____head', f'LowerLeg_{L}': f'lowerleg01.{L}____head', f'Foot_{L}': f'foot.{L}____head'})


def mapa_ossos(D):
    pai = {b['name']: b['parent'] for b in D.ossos}
    m = []
    for b in D.ossos:
        n = b['name']
        while n not in MH_PARA_Q:
            n = pai[n]
            if n is None:
                raise ValueError(b['name'])
        m.append(OSSOS_Q.index(MH_PARA_Q[n]))
    return np.array(m)


def pesos_base(D):
    """Pesos de pele da malha base, somados nos 17 ossos (matriz densa n x 17)."""
    mapa = mapa_ossos(D)
    W = np.zeros((D.n, len(OSSOS_Q)))
    for v in range(D.n):
        a, b = D.wOff[v], D.wOff[v + 1]
        for k in range(a, b):
            W[v, mapa[D.wBone[k]]] += D.wVal[k]
    s = W.sum(1, keepdims=True)
    s[s == 0] = 1
    return W / s


def ler_referencia(caminho):
    d = open(caminho, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n])
    nos = j['nodes']
    pos = {}
    for nd in nos:
        if nd.get('name') in OSSOS_Q:
            pos[nd['name']] = np.array(nd.get('translation', [0, 0, 0]), dtype=np.float64)
            assert 'rotation' not in nd or np.allclose(nd['rotation'], [0, 0, 0, 1])
    mundo = {}
    for b in OSSOS_Q:
        mundo[b] = pos[b] + (mundo[PAI_Q[b]] if b in PAI_Q else 0)
    return mundo


def quat_de_vetores(a, b):
    a = a / np.linalg.norm(a)
    b = b / np.linalg.norm(b)
    c = np.cross(a, b)
    w = 1 + np.dot(a, b)
    if w < 1e-8:
        eixo = np.cross(a, [1, 0, 0])
        if np.linalg.norm(eixo) < 1e-6:
            eixo = np.cross(a, [0, 1, 0])
        eixo /= np.linalg.norm(eixo)
        return np.array([eixo[0], eixo[1], eixo[2], 0.0])
    q = np.array([c[0], c[1], c[2], w])
    return q / np.linalg.norm(q)


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def qinv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


def qrot(q, v):
    u = q[:3]
    s = q[3]
    return 2 * np.dot(u, v) * u + (s * s - np.dot(u, u)) * v + 2 * s * np.cross(u, v)


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def esqueleto(J, ref):
    """J: posição (m) de cada osso Q no corpo. Devolve rotação de repouso no mundo e locais."""
    R = {}
    for b in OSSOS_Q:
        if b in FILHO_Q:
            d_mh = J[FILHO_Q[b]] - J[b]
            d_q = ref[FILHO_Q[b]] - ref[b]
            R[b] = quat_de_vetores(d_mh, d_q)  # leva o osso do MakeHuman à direção do osso fornecido
        else:
            R[b] = R[PAI_Q[b]]
    Wr = {b: qinv(R[b]) for b in OSSOS_Q}  # rotação de repouso no mundo
    loc = {}
    for b in OSSOS_Q:
        if b in PAI_Q:
            p = PAI_Q[b]
            rot = qmul(qinv(Wr[p]), Wr[b])
            tr = qrot(qinv(Wr[p]), J[b] - J[p])
        else:
            rot, tr = Wr[b], J[b].copy()
        loc[b] = (tr, rot / np.linalg.norm(rot))
    return Wr, loc

# ---------------------------------------------------------------------------- malhas (proxies ajustados)

ESCALA = 0.1  # o MakeHuman trabalha em decímetros


def ajustar(px, V):
    esc = np.array([abs(V[a, i] - V[b, i]) / den for i, (a, b, den) in enumerate(px['meta']['scale'])])
    return (V[px['refs']] * px['w'][..., None]).sum(1) + px['off'] * esc


def normais(P, tris):
    N = np.zeros_like(P)
    a, b, c = P[tris[:, 0]], P[tris[:, 1]], P[tris[:, 2]]
    fn = np.cross(b - a, c - a)
    for k in range(3):
        np.add.at(N, tris[:, k], fn)
    n = np.linalg.norm(N, axis=1, keepdims=True)
    n[n == 0] = 1
    return N / n


def triangulos(px):
    t, tu = [], []
    for f, (fv, fu) in enumerate(zip(px['fv'], px['fu'])):
        if px['fs'][f] == 4:
            t += [(fv[0], fv[1], fv[2]), (fv[0], fv[2], fv[3])]
            tu += [(fu[0], fu[1], fu[2]), (fu[0], fu[2], fu[3])]
        else:
            t.append(tuple(fv[:3]))
            tu.append(tuple(fu[:3]))
    return np.array(t), np.array(tu)


def malha(px, V, Wb, extra_uv=None):
    """Malha pronta para o glTF: posições (m), normais, uv, juntas e pesos (4 por vértice)."""
    P = ajustar(px, V) * ESCALA
    W = (Wb[px['refs']] * px['w'][..., None]).sum(1)
    t, tu = triangulos(px)
    N = normais(P, t)
    chave = {}
    vi = []
    ui = []
    ind = []
    for tri, tri_u in zip(t, tu):
        for v, u in zip(tri, tri_u):
            k = (int(v), int(u))
            if k not in chave:
                chave[k] = len(vi)
                vi.append(v)
                ui.append(u)
            ind.append(chave[k])
    vi = np.array(vi)
    ui = np.array(ui)
    uv = px['uv'][ui].copy()
    uv[:, 1] = 1 - uv[:, 1]
    return {'P': P[vi], 'N': N[vi], 'UV': uv, 'W': W[vi], 'I': np.array(ind, dtype=np.uint32), 'orig': vi, 'Pall': P}


def top4(W):
    """4 maiores influências por vértice: juntas em uint8 e pesos em uint8 normalizado (soma exata 255)."""
    idx = np.argsort(-W, axis=1)[:, :4]
    val = np.take_along_axis(W, idx, 1)
    s = val.sum(1, keepdims=True)
    s[s == 0] = 1
    q = np.round(val / s * 255).astype(np.int32)
    q[:, 0] += 255 - q.sum(1)
    return idx.astype(np.uint8), q.astype(np.uint8)

# ---------------------------------------------------------------------------- rosto: pele em alta resolução e barba pintada

# Ilha da cabeça no atlas de pele do MakeHuman (u0, v0, u1, v1; v de cima para baixo). A ilha fica
# deitada: o queixo aponta para a direita (+u), o alto da cabeça para a esquerda.
RECORTE = (0.635, 0.17, 0.975, 0.86)
TAM_ROSTO = (384, 768)


def ss(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def peso_barba(B, estilo):
    """0..1 de barba num ponto da malha base neutra (dm): queixo, faces até a costeleta e bigode."""
    x, y, z = np.abs(B[..., 0]), B[..., 1], B[..., 2]
    theta = np.arctan2(x, z - 0.64)  # 0 = frente do queixo, ~pi/2 = lado (orelha)
    y_sup = 6.68 + 0.42 * ss(0.25, 1.1, theta)
    y_inf = (6.0 if estilo == 'cheia' else 6.1) + 0.62 * ss(0.7, 1.45, theta)
    e = 0.06
    m = ss(y_inf, y_inf + e, y) * (1 - ss(y_sup - e, y_sup, y)) * (1 - ss(1.36, 1.5, theta))
    bigode = ss(6.6, 6.65, y) * (1 - ss(6.77, 6.83, y)) * (1 - ss(0.24, 0.31, x)) * ss(1.28, 1.4, z)
    labios = (1 - ss(0.16, 0.22, x)) * ss(6.44, 6.48, y) * (1 - ss(6.63, 6.67, y)) * ss(1.34, 1.42, z)
    return np.clip(np.maximum(m, bigode) * (1 - labios), 0, 1)


def rasterizar(uvpx, val, W, H):
    """Interpola `val` (ntri, 3, k) nos pixels cobertos pelos triângulos `uvpx` (ntri, 3, 2)."""
    k = val.shape[2]
    out = np.full((H, W, k), np.nan, np.float32)
    for tri, v in zip(uvpx, val):
        x0, y0 = np.floor(tri.min(0)).astype(int)
        x1, y1 = np.ceil(tri.max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        if x1 <= x0 or y1 <= y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        a, b, c = tri
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
        l3 = 1 - l1 - l2
        dentro = (l1 >= -0.02) & (l2 >= -0.02) & (l3 >= -0.02)
        vals = l1[..., None] * v[0] + l2[..., None] * v[1] + l3[..., None] * v[2]
        bloco = out[y0:y1, x0:x1]
        bloco[dentro] = vals[dentro]
    # borda de segurança: estende os valores alguns pixels para fora das ilhas (mipmaps)
    for _ in range(6):
        vazio = np.isnan(out[..., 0])
        if not vazio.any():
            break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            viz = np.roll(np.roll(out, dy, 0), dx, 1)
            enche = vazio & ~np.isnan(viz[..., 0])
            out[enche] = viz[enche]
            vazio = np.isnan(out[..., 0])
    return out


def fios(W, H, n, semente, comp=(10, 24), ang=0.0):
    """Campo de fios (0..1) desenhado a traço: apontam para +x (= para baixo no rosto)."""
    from PIL import ImageDraw
    rng = np.random.default_rng(semente)
    im = Image.new('L', (W, H), 0)
    dr = ImageDraw.Draw(im)
    for _ in range(n):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        L = rng.uniform(*comp)
        a = rng.normal(ang, 0.32)
        dr.line([(x, y), (x + math.cos(a) * L, y + math.sin(a) * L)], fill=int(rng.uniform(110, 255)), width=1)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(0.5)), np.float32) / 255


def textura_rosto(D, px, fontes, estilo, cor, semente):
    """Recorte da ilha da cabeça na resolução original (2048) e, se houver, barba pintada fio a fio."""
    u0, v0, u1, v1 = RECORTE
    acc = None
    for nome, peso in fontes:
        im = Image.open(D.pasta + 'textures/' + nome).convert('RGB')
        S = im.size[0]
        im = im.crop((int(u0 * S), int(v0 * S), int(u1 * S), int(v1 * S)))
        a = np.asarray(im, np.float32) * peso
        acc = a if acc is None else acc + a
    H, W = acc.shape[:2]
    if estilo:
        B0 = ajustar(px, D.base)
        t, tu = triangulos(px)
        uv = px['uv'][tu].copy()
        uv[..., 1] = 1 - uv[..., 1]
        dentro = ((uv[..., 0] >= u0) & (uv[..., 0] <= u1) & (uv[..., 1] >= v0) & (uv[..., 1] <= v1)).all(1)
        uvpx = np.stack([(uv[dentro][..., 0] - u0) / (u1 - u0) * W, (uv[dentro][..., 1] - v0) / (v1 - v0) * H], -1)
        pos = rasterizar(uvpx, B0[t[dentro]], W, H)
        m = np.nan_to_num(peso_barba(pos, estilo))
        cheia = estilo == 'cheia'
        f = fios(W, H, 26000 if cheia else 20000, semente, comp=(12, 30) if cheia else (5, 11))
        f2 = fios(W, H, 9000, semente + 7, comp=(8, 20))
        dens = np.clip((0.62 if cheia else 0.22) + 0.75 * f + 0.25 * f2, 0, 1)
        alfa = (m * dens * (1.0 if cheia else 0.8))[..., None]
        c = np.array(cor, np.float32) * 255
        brilho = (0.8 + 0.45 * f - 0.2 * f2)[..., None]
        acc = acc * (1 - 0.18 * m[..., None])  # sombra da barba na pele
        acc = acc * (1 - alfa) + np.clip(c * brilho, 0, 255) * alfa
    im = Image.fromarray(np.clip(acc, 0, 255).astype(np.uint8)).resize(TAM_ROSTO, Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=88, optimize=True)
    return b.getvalue()


def separar_rosto(m):
    """Divide a malha do corpo: triângulos da ilha da cabeça (textura própria) e o resto (pele comum)."""
    u0, v0, u1, v1 = RECORTE
    I = m['I'].reshape(-1, 3)
    uv = m['UV'][I]
    rosto = ((uv[..., 0] >= u0) & (uv[..., 0] <= u1) & (uv[..., 1] >= v0) & (uv[..., 1] <= v1)).all(1)
    # o retângulo do atlas também pega pedaços de outras ilhas: só a cabeça e o pescoço ficam
    cab = (m['W'][:, OSSOS_Q.index('Head')] + m['W'][:, OSSOS_Q.index('Neck')]) > 0.5
    rosto &= cab[I].all(1)
    partes = []
    for sel in (rosto, ~rosto):
        tri = I[sel]
        usados = np.unique(tri)
        novo = np.full(len(m['P']), -1, np.int64)
        novo[usados] = np.arange(len(usados))
        p = {k: m[k][usados] for k in ('P', 'N', 'UV', 'W')}
        p['I'] = novo[tri].ravel().astype(np.uint32)
        partes.append(p)
    r = partes[0]
    r['UV'] = np.stack([(r['UV'][:, 0] - u0) / (u1 - u0), (r['UV'][:, 1] - v0) / (v1 - v0)], 1)
    return partes[0], partes[1]

# ---------------------------------------------------------------------------- texturas

def jpg(im, tam, q=86):
    im = im.convert('RGB').resize((tam, tam), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=q, optimize=True, progressive=False)
    return b.getvalue()


def png(im, tam):
    im = im.resize((tam, tam), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, 'PNG', optimize=True)
    return b.getvalue()


def pele(D, fontes, tam=1024):
    """Mistura de peles do MakeHuman (mesmo mapa UV): tom mediterrâneo/levantino."""
    acc = None
    for nome, peso in fontes:
        im = Image.open(D.pasta + 'textures/' + nome).convert('RGB').resize((tam, tam), Image.LANCZOS)
        a = np.asarray(im, np.float32) * peso
        acc = a if acc is None else acc + a
    return jpg(Image.fromarray(np.clip(acc, 0, 255).astype(np.uint8)), tam)


def cabelo_cinza(D, nome, tam=1024):
    """Cabelo em tons de cinza claros (a cor vem do material, por personagem)."""
    im = Image.open(D.pasta + 'textures/' + nome).convert('RGBA').resize((tam, tam), Image.LANCZOS)
    a = np.asarray(im, np.float32)
    lum = a[..., :3] @ np.array([0.299, 0.587, 0.114])
    vis = a[..., 3] > 40
    ref = np.percentile(lum[vis], 92) if vis.any() else 255
    l = np.clip(lum / max(ref, 1) * 235, 0, 255)
    out = np.dstack([l, a[..., 3]]).astype(np.uint8)
    return png(Image.fromarray(out, 'LA'), tam)


def textura_simples(D, nome, tam):
    im = Image.open(D.pasta + 'textures/' + nome)
    return png(im.convert('RGBA'), tam) if im.mode in ('RGBA', 'LA', 'P') else jpg(im, tam)

# ---------------------------------------------------------------------------- escrita do GLB

class GLB:
    def __init__(self):
        self.j = {'asset': {'version': '2.0', 'generator': 'gerar-humanos.py (dados MakeHuman CC0)'},
                  'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [], 'textures': [],
                  'images': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
                  'accessors': [], 'bufferViews': [], 'buffers': [], 'skins': []}
        self.bin = bytearray()

    def _view(self, dados, alvo=None, passo=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(dados)}
        if alvo:
            v['target'] = alvo
        if passo:
            v['byteStride'] = passo
        self.bin += dados
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def normal8(self, N):
        # KHR_mesh_quantization: normal em int8 normalizado, VEC3 com passo de 4 bytes
        q = np.zeros((len(N), 4), np.int8)
        q[:, :3] = np.round(np.clip(N, -1, 1) * 127)
        self.j.setdefault('extensionsUsed', ['KHR_mesh_quantization'])
        self.j.setdefault('extensionsRequired', ['KHR_mesh_quantization'])
        self.j['accessors'].append({'bufferView': self._view(q.tobytes(), 34962, 4), 'componentType': 5120, 'normalized': True,
                                    'count': len(N), 'type': 'VEC3'})
        return len(self.j['accessors']) - 1

    def acessor(self, arr, tipo, alvo=34962, normalizado=False, minmax=False):
        arr = np.ascontiguousarray(arr)
        comp = {np.dtype(np.float32): 5126, np.dtype(np.uint16): 5123, np.dtype(np.uint32): 5125, np.dtype(np.uint8): 5121}[arr.dtype]
        if arr.dtype.itemsize < 4 and arr.ndim == 2 and (arr.shape[1] * arr.dtype.itemsize) % 4:
            raise ValueError('atributo desalinhado')
        a = {'bufferView': self._view(arr.tobytes(), alvo), 'componentType': comp, 'count': int(arr.shape[0]), 'type': tipo}
        if normalizado:
            a['normalized'] = True
        if minmax:
            a['min'] = arr.min(0).tolist()
            a['max'] = arr.max(0).tolist()
        self.j['accessors'].append(a)
        return len(self.j['accessors']) - 1

    def imagem(self, dados, mime):
        bv = self._view(dados)
        self.j['images'].append({'bufferView': bv, 'mimeType': mime})
        self.j['textures'].append({'sampler': 0, 'source': len(self.j['images']) - 1})
        return len(self.j['textures']) - 1

    def material(self, nome, tex=None, cor=(1, 1, 1, 1), rough=0.6, alfa=None, duplo=False):
        m = {'name': nome, 'pbrMetallicRoughness': {'baseColorFactor': list(cor), 'metallicFactor': 0.0, 'roughnessFactor': rough}}
        if tex is not None:
            m['pbrMetallicRoughness']['baseColorTexture'] = {'index': tex}
        if alfa:
            m['alphaMode'] = 'MASK'
            m['alphaCutoff'] = alfa
        if duplo:
            m['doubleSided'] = True
        self.j['materials'].append(m)
        return len(self.j['materials']) - 1

    def no(self, d):
        self.j['nodes'].append(d)
        return len(self.j['nodes']) - 1

    def salvar(self, caminho):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        while len(js) % 4:
            js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(caminho, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(js), 0x4E4F534A))
            f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942))
            f.write(self.bin)

# ---------------------------------------------------------------------------- elenco

PELES = {
    # tom mediterrâneo: pele clara do MakeHuman misturada com a africana do mesmo grupo de idade
    'jovem_m': [('skin_young_caucasian_male.jpg', 0.62), ('skin_young_african_male.jpg', 0.38)],
    'madura_m': [('skin_middleage_caucasian_male.jpg', 0.62), ('skin_middleage_african_male.jpg', 0.38)],
    'velho_m': [('skin_old_caucasian_male.jpg', 0.65), ('skin_old_african_male.jpg', 0.35)],
    'jovem_f': [('skin_young_caucasian_female.jpg', 0.66), ('skin_young_african_female.jpg', 0.34)],
    'madura_f': [('skin_middleage_caucasian_female.jpg', 0.64), ('skin_middleage_african_female.jpg', 0.36)],
    'romano': [('skin_middleage_caucasian_male.jpg', 0.85), ('skin_middleage_african_male.jpg', 0.15)],
    'escura_m': [('skin_middleage_african_male.jpg', 0.85), ('skin_middleage_caucasian_male.jpg', 0.15)],
}
CORES = {'castanho': (0.16, 0.1, 0.065), 'escuro': (0.075, 0.055, 0.045), 'grisalho': (0.42, 0.39, 0.36),
         'branco': (0.78, 0.76, 0.72), 'ruivo': (0.3, 0.14, 0.07)}
SEM = {'african': 0.18, 'asian': 0.1, 'caucasian': 0.72}  # mistura "semítica" aproximada do MakeHuman

ELENCO = {
    'jesus': dict(genero=1, anos=33, musculo=0.55, peso=0.45, altura=0.55, proporcao=0.7, **SEM, pele='jovem_m', cabelo='long01', corCabelo='castanho',
                  barba='cheia', compBarba=0.012, sobrancelha='eyebrow001', olhos='brown', corpo='male1591',
                  detalhes={'nose/nose-hump-incr': 0.3, 'nose/nose-scale-vert-incr': 0.2, 'cheek/l-cheek-bones-incr': 0.2, 'cheek/r-cheek-bones-incr': 0.2}),
    'pedro': dict(genero=1, anos=52, musculo=0.68, peso=0.62, altura=0.62, proporcao=0.5, **SEM, pele='madura_m', cabelo='short04', corCabelo='grisalho',
                  barba='cheia', compBarba=0.008, sobrancelha='eyebrow002', olhos='darkbrown', corpo='male1591',
                  detalhes={'nose/nose-scale-horiz-incr': 0.4, 'head/head-square': 0.4, 'nose/nose-flaring-incr': 0.3}),
    'joao': dict(genero=1, anos=19, musculo=0.48, peso=0.38, altura=0.45, proporcao=0.75, **SEM, pele='jovem_m', cabelo='short02', corCabelo='escuro',
                 barba=None, sobrancelha='eyebrow001', olhos='brown', corpo='male1591', detalhes={'head/head-oval': 0.4}),
    'tiago': dict(genero=1, anos=31, musculo=0.6, peso=0.52, altura=0.58, proporcao=0.6, **SEM, pele='jovem_m', cabelo='short02', corCabelo='escuro',
                  barba='cheia', compBarba=0.006, sobrancelha='eyebrow004', olhos='darkbrown', corpo='male1591', detalhes={'nose/nose-hump-incr': 0.5}),
    'judas': dict(genero=1, anos=36, musculo=0.5, peso=0.4, altura=0.5, proporcao=0.55, **SEM, pele='madura_m', cabelo='short01', corCabelo='escuro',
                  barba='curta', compBarba=0.0, sobrancelha='eyebrow006', olhos='blackbrown', corpo='male1591',
                  detalhes={'head/head-triangular': 0.4, 'cheek/l-cheek-inner-decr': 0.3, 'cheek/r-cheek-inner-decr': 0.3}),
    'pilatos': dict(genero=1, anos=50, musculo=0.5, peso=0.58, altura=0.6, proporcao=0.6, african=0.05, asian=0.05, caucasian=0.9, pele='romano',
                    cabelo='short01', corCabelo='grisalho', barba=None, sobrancelha='eyebrow003', olhos='grey', corpo='male1591',
                    detalhes={'nose/nose-greek-incr': 0.5, 'chin/chin-prominent-incr': 0.3}),
    'caifas': dict(genero=1, anos=58, musculo=0.45, peso=0.68, altura=0.5, proporcao=0.5, **SEM, pele='madura_m', cabelo='short04', corCabelo='grisalho',
                   barba='cheia', compBarba=0.016, sobrancelha='eyebrow007', olhos='darkbrown', corpo='male1591', detalhes={'nose/nose-hump-incr': 0.6}),
    'anciao': dict(genero=1, anos=74, musculo=0.35, peso=0.42, altura=0.45, proporcao=0.5, **SEM, pele='velho_m', cabelo='short04', corCabelo='branco',
                   barba='cheia', compBarba=0.02, sobrancelha='eyebrow002', olhos='brown', corpo='male1591'),
    'homem-jovem': dict(genero=1, anos=24, musculo=0.55, peso=0.45, altura=0.5, proporcao=0.6, **SEM, pele='jovem_m', cabelo='short02', corCabelo='escuro',
                        barba='curta', compBarba=0.0, sobrancelha='eyebrow004', olhos='brown', corpo='male1591'),
    'homem-medio': dict(genero=1, anos=40, musculo=0.58, peso=0.56, altura=0.52, proporcao=0.5, **SEM, pele='madura_m', cabelo='short03', corCabelo='castanho',
                        barba='cheia', compBarba=0.006, sobrancelha='eyebrow002', olhos='darkbrown', corpo='male1591', detalhes={'nose/nose-scale-depth-incr': 0.3}),
    'homem-forte': dict(genero=1, anos=46, musculo=0.7, peso=0.66, altura=0.55, proporcao=0.45, **SEM, pele='madura_m', cabelo='short04', corCabelo='castanho',
                        barba='cheia', compBarba=0.008, sobrancelha='eyebrow005', olhos='brown', corpo='male1591', detalhes={'nose/nose-scale-horiz-incr': 0.4}),
    'viajante': dict(genero=1, anos=29, musculo=0.6, peso=0.48, altura=0.55, proporcao=0.65, **SEM, pele='jovem_m', cabelo='short03', corCabelo='escuro',
                     barba='curta', compBarba=0.0, sobrancelha='eyebrow004', olhos='darkbrown', corpo='male1591'),
    'simao': dict(genero=1, anos=40, musculo=0.72, peso=0.55, altura=0.6, proporcao=0.6, african=0.85, asian=0.0, caucasian=0.15, pele='escura_m',
                  cabelo='short04', corCabelo='escuro', barba='curta', compBarba=0.0, sobrancelha='eyebrow001', olhos='blackbrown', corpo='male1591'),
    'maria': dict(genero=0, anos=47, musculo=0.45, peso=0.48, altura=0.42, proporcao=0.6, **SEM, pele='madura_f', cabelo='ponytail01', corCabelo='escuro',
                  barba=None, sobrancelha='eyebrow010', olhos='brown', corpo='female1605', cilios='eyelashes02'),
    'madalena': dict(genero=0, anos=28, musculo=0.45, peso=0.4, altura=0.45, proporcao=0.75, **SEM, pele='jovem_f', cabelo='long01', corCabelo='castanho',
                     barba=None, sobrancelha='eyebrow011', olhos='brownlight', corpo='female1605', cilios='eyelashes02'),
    'serva': dict(genero=0, anos=19, musculo=0.4, peso=0.38, altura=0.35, proporcao=0.6, **SEM, pele='jovem_f', cabelo='ponytail01', corCabelo='escuro',
                  barba=None, sobrancelha='eyebrow010', olhos='darkbrown', corpo='female1605', cilios='eyelashes02'),
    'mulher-jovem': dict(genero=0, anos=23, musculo=0.42, peso=0.42, altura=0.45, proporcao=0.65, **SEM, pele='jovem_f', cabelo='long01', corCabelo='escuro',
                         barba=None, sobrancelha='eyebrow011', olhos='darkbrown', corpo='female1605', cilios='eyelashes02'),
    'mulher': dict(genero=0, anos=36, musculo=0.45, peso=0.52, altura=0.42, proporcao=0.5, **SEM, pele='madura_f', cabelo='braid01', corCabelo='escuro',
                   barba=None, sobrancelha='eyebrow012', olhos='brown', corpo='female1605', cilios='eyelashes02'),
    'menino': dict(genero=1, anos=9, musculo=0.5, peso=0.45, altura=0.5, proporcao=0.5, **SEM, pele='jovem_m', cabelo='short02', corCabelo='escuro',
                   barba=None, sobrancelha='eyebrow001', olhos='brown', corpo='male1591'),
    'menina': dict(genero=0, anos=9, musculo=0.5, peso=0.45, altura=0.5, proporcao=0.5, **SEM, pele='jovem_f', cabelo='braid01', corCabelo='castanho',
                   barba=None, sobrancelha='eyebrow010', olhos='brown', corpo='female1605', cilios='eyelashes02'),
}


def linear(c):
    return [((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c]


def gerar(pasta, referencia, saida, so=None):
    D = Dados(pasta)
    Wb = pesos_base(D)
    ref = ler_referencia(referencia)
    g = GLB()
    cat = D.catalogo
    mat_cache = {}
    tex_cache = {}

    def tex(chave, fn):
        if chave not in tex_cache:
            dados = fn()
            tex_cache[chave] = g.imagem(dados, 'image/png' if dados[:4] == b'\x89PNG' else 'image/jpeg')
        return tex_cache[chave]

    def mat(chave, fn):
        if chave not in mat_cache:
            mat_cache[chave] = fn()
        return mat_cache[chave]

    for nome, p in ELENCO.items():
        if so and nome not in so:
            continue
        V = morfar(D, p)
        px_corpo = D.proxy('body_' + p['corpo'])
        corpo = malha(px_corpo, V, Wb)
        # chão em y = 0 e centro do quadril em x = z = 0
        J = {b: D.junta(V, JUNTA_Q[b]) * ESCALA for b in OSSOS_Q}
        chao = corpo['Pall'][:, 1].min()
        desloc = np.array([J['Hips'][0], chao, J['Hips'][2]])
        for b in J:
            J[b] = J[b] - desloc
        Wr, loc = esqueleto(J, ref)
        rosto, resto = separar_rosto(corpo)
        cor_b = 'grisalho' if p['corCabelo'] == 'grisalho' else p['corCabelo']
        partes = [('Corpo', resto, mat('pele_' + p['pele'], lambda: g.material('Pele', tex('pele_' + p['pele'], lambda: pele(D, PELES[p['pele']])), rough=0.62)), None),
                  ('Rosto', rosto, g.material('Rosto', tex('rosto_' + nome, lambda: textura_rosto(D, px_corpo, PELES[p['pele']], p.get('barba'), CORES[cor_b], hash(nome) % 1000)), rough=0.58), None)]
        olhos = malha(D.proxy('eyes_low-poly'), V, Wb)
        partes.append(('Olhos', olhos, mat('olhos_' + p['olhos'], lambda: g.material('Olhos', tex('olhos_' + p['olhos'], lambda: textura_simples(D, f'eyes_{p["olhos"]}.png', 256)), rough=0.15)), None))
        sb = p['sobrancelha']
        partes.append(('Sobrancelhas', malha(D.proxy('eyebrows_' + sb), V, Wb),
                       mat('sb_' + sb + p['corCabelo'], lambda: g.material('Sobrancelhas', tex('sb_' + sb, lambda: cabelo_cinza(D, f'eyebrows_{sb}.png', 256)),
                                                                          cor=linear(CORES[p['corCabelo']]) + [1], rough=0.8, alfa=0.35, duplo=True)), None))
        cl = p.get('cilios', 'eyelashes01')
        partes.append(('Cilios', malha(D.proxy('eyelashes_' + cl), V, Wb),
                       mat('cl_' + cl, lambda: g.material('Cilios', tex('cl_' + cl, lambda: textura_simples(D, f'eyelashes_{cl}.png', 256)), rough=0.8, alfa=0.4, duplo=True)), None))
        if p.get('cabelo'):
            hc = p['cabelo']
            partes.append(('Cabelo', malha(D.proxy('hair_' + hc), V, Wb),
                           mat('cab_' + hc + p['corCabelo'], lambda: g.material('Cabelo', tex('cab_' + hc, lambda: cabelo_cinza(D, f'hair_{hc}.png', 512)),
                                                                              cor=linear(CORES[p['corCabelo']]) + [1], rough=0.55, alfa=0.42, duplo=True)), None))
        # nós: raiz do personagem > Armature > ossos; malhas com pele
        no_raiz = g.no({'name': nome, 'children': []})
        g.j['scenes'][0]['nodes'].append(no_raiz)
        idx_osso = {}
        for b in OSSOS_Q:
            tr, rot = loc[b]
            idx_osso[b] = g.no({'name': b, 'translation': [float(x) for x in tr], 'rotation': [float(x) for x in rot]})
        for b in OSSOS_Q:
            filhos = [idx_osso[c] for c in OSSOS_Q if PAI_Q.get(c) == b]
            if filhos:
                g.j['nodes'][idx_osso[b]]['children'] = filhos
        arm = g.no({'name': 'Armature', 'children': [idx_osso['Hips']]})
        g.j['nodes'][no_raiz]['children'].append(arm)
        ibm = []
        for b in OSSOS_Q:
            M = np.eye(4)
            M[:3, :3] = qmat(Wr[b])
            M[:3, 3] = J[b]
            ibm.append(np.linalg.inv(M).T.reshape(-1))  # coluna-maior
        ibm_acc = g.acessor(np.array(ibm, np.float32), 'MAT4', alvo=None)
        g.j['skins'].append({'inverseBindMatrices': ibm_acc, 'joints': [idx_osso[b] for b in OSSOS_Q], 'skeleton': idx_osso['Hips'], 'name': nome})
        skin = len(g.j['skins']) - 1
        for pnome, m, mi, _ in partes:
            P = (m['P'] - desloc).astype(np.float32)
            ji, jw = top4(m['W'])
            uvq = np.round(np.clip(m['UV'], 0, 1) * 65535).astype(np.uint16)
            attrs = {'POSITION': g.acessor(P, 'VEC3', minmax=True), 'NORMAL': g.normal8(m['N']),
                     'TEXCOORD_0': g.acessor(uvq, 'VEC2', normalizado=True), 'JOINTS_0': g.acessor(ji, 'VEC4'),
                     'WEIGHTS_0': g.acessor(jw, 'VEC4', normalizado=True)}
            ind = m['I'].astype(np.uint16) if len(P) < 65535 else m['I']
            g.j['meshes'].append({'name': f'{nome}_{pnome}', 'primitives': [{'attributes': attrs, 'indices': g.acessor(ind, 'SCALAR', alvo=34963), 'material': mi}]})
            mn = g.no({'name': pnome, 'mesh': len(g.j['meshes']) - 1, 'skin': skin})
            g.j['nodes'][no_raiz]['children'].append(mn)
        quadril = float(J['Hips'][1])
        g.j['nodes'][no_raiz]['extras'] = {'quadril': quadril, 'altura': float(corpo['Pall'][:, 1].max() - chao), 'barba': p.get('barba'), 'cabelo': p.get('cabelo')}
        print(f'{nome}: altura {corpo["Pall"][:, 1].max() - chao:.2f} m, quadril {quadril:.2f} m, {len(corpo["I"]) // 3} triângulos no corpo')
    g.salvar(saida)
    print('gravado', saida, f'{len(g.bin) / 1e6:.2f} MB')


if __name__ == '__main__':
    so = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None
    gerar(sys.argv[1], sys.argv[2], sys.argv[3], so)
