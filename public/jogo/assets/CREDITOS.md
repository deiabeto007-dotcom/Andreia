# Créditos dos modelos 3D

| Pasta | Modelos | Autor | Licença |
|---|---|---|---|
| `personagens/` | Casual Man, Casual Woman, Business Man, Business Woman, Construction Worker, Doctor, Runner, Soldier | "People" by vinish.dev (https://vinish.dev/free-3d-models/people/) | CC BY 4.0 — **alterados**: no jogo recebem vestes, mantos, véus e barbas de época por cima, e cores de tecido trocadas |
| `humanos/elenco.glb` | Elenco realista: 20 pessoas (Jesus, apóstolos, Maria, Madalena, Pilatos, Caifás, povo, crianças) com corpo, rosto, olhos, sobrancelhas, cílios, cabelo e barba | Dados do MakeHuman (malha base, alvos de forma, peles, cabelos, olhos) publicados em domínio público no pacote npm `ara3d-data` (https://www.npmjs.com/package/ara3d-data) | CC0 1.0. Gerado offline por `scripts/gerar-humanos.py` (só os dados; nenhum código de terceiros é executado): idade, sexo, peso, músculo e altura por personagem, tom de pele mediterrâneo, barbas pintadas no rosto, no mesmo esqueleto de `personagens/` para usar as animações Idle/Walk/Run deles |
| `romanos/`, `cenario/` (greek-and-roman) | Roman Legionary Soldier, Ancient Market Stall, Classical Pottery Set, Ancient Greek Items Set, Olive Grove Set, Classical Column Kit, Roman Courtyard Villa, Roman Basilica, Roman Aqueduct Set | Shuriken Studio (https://shuriken.studio/kits/greek-and-roman) | Licença de modelos gratuitos da Shuriken Studio (ver `LICENSE-shuriken.txt`): uso livre em jogos; proibido redistribuir os modelos soltos |
| `animais/`, `plantas/`, `cenario/` (carroça, sacos, barril, feno, caixote, fogueira, poço, rochas, tocha, tora) | Farm Animals, Animals Pack, Nature Crops, Nature Pack Vol.3, Desert Pack, Medieval Village Pack, Survival Pack | Quaternius (https://quaternius.com), via OpenGameArt | CC0 1.0 (domínio público). Convertidos de FBX/OBJ para GLB com Three.js (escala em metros, base no chão) |

Substituições declaradas (não há modelo gratuito disponível): o **burro** é o cavalo em escala menor e cor cinza;
as **cabras** são o modelo de ovelha com pelagem escura; **crianças** são o menino e a menina do elenco realista. Não há camelo.

## Música

O canto gregoriano é sintetizado no próprio navegador (Web Audio, `js/canto.js`): vozes masculinas em uníssono com
formantes de vogais latinas e reverberação de nave de igreja, sem bordão nem ronco grave contínuo. Nenhum arquivo de
áudio é baixado.

- **Salve Regina (tom simples)**, melodia tradicional (Liber Usualis, 1961, p. 279), domínio público. A partitura em
  GABC foi transcrita por Andrew Hinkley (GregoBase) e vem dos exemplos do pacote Python `chant21`
  (MIT License, Copyright (c) 2020 Bas Cornelissen); o jogo lê o GABC com um leitor próprio.
- Kyrie, Agnus Dei, Pater noster, Adoramus te, Christus factus est, Ubi caritas, Hosanna e Alleluia: textos
  litúrgicos latinos de domínio público com melodias originais nos modos eclesiásticos.
