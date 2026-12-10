import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";

const VERSION = "0.5.0";

const ENDER5 = {
    largura: 220,
    profundidade: 220,
    altura: 300
};

/*
    A margem de 40 mm é RECOMENDADA e serve para alerta/área segura.
    O algoritmo usa uma margem física mínima menor para ainda permitir
    o aproveitamento da mesa completa quando necessário.
*/
const MARGEM_FISICA_MINIMA_MM = 5;

const $ = seletor =>
    document.querySelector(seletor);

const els = {
    pastaStl: $("#pastaStl"),
    btnSelecionarPasta: $("#btnSelecionarPasta"),
    btnCarregarExemplo: $("#btnCarregarExemplo"),
    arquivosInfo: $("#arquivosInfo"),

    mesaLargura: $("#mesaLargura"),
    mesaProfundidade: $("#mesaProfundidade"),
    mesaAltura: $("#mesaAltura"),
    btnRestaurarEnder: $("#btnRestaurarEnder"),

    espacamento: $("#espacamento"),
    margemBorda: $("#margemBorda"),
    permitirRotacao: $("#permitirRotacao"),
    btnOrganizar: $("#btnOrganizar"),

    semSelecao: $("#semSelecao"),
    editorModelo: $("#editorModelo"),
    selecionadoIndice: $("#selecionadoIndice"),
    modeloX: $("#modeloX"),
    modeloY: $("#modeloY"),
    modeloRotacao: $("#modeloRotacao"),
    btnAlternarMesa: $("#btnAlternarMesa"),
    btnDuplicar: $("#btnDuplicar"),
    btnRemover: $("#btnRemover"),

    viewport: $("#viewport"),
    placeholder: $("#placeholder"),
    dimensaoMesaTitulo: $("#dimensaoMesaTitulo"),
    btnMesaAnterior: $("#btnMesaAnterior"),
    btnMesaProxima: $("#btnMesaProxima"),
    indicadorMesa: $("#indicadorMesa"),
    ocupacaoMesa: $("#ocupacaoMesa"),
    alertaMesaCheia: $("#alertaMesaCheia"),
    alertaMesaTexto: $("#alertaMesaTexto"),

    listaModelos: $("#listaModelos"),
    qtdModelos: $("#qtdModelos"),
    qtdMesas: $("#qtdMesas"),
    nomeConjunto: $("#nomeConjunto"),
    btnBaixarMesa: $("#btnBaixarMesa"),
    btnBaixarTodas: $("#btnBaixarTodas"),
    btnLimpar: $("#btnLimpar"),

    statusTopo: $("#statusTopo")
};

const loader = new STLLoader();
const exporter = new STLExporter();

let scene;
let camera;
let renderer;
let controls;

let grupoMesa;
let grupoModelos;
let mesaVisual = null;

let modelos = [];
let proximoId = 1;
let selecionadoId = null;
let mesaAtual = 0;
let totalMesas = 1;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();


function numero(valor, padrao = 0) {
    const n = Number(valor);

    return Number.isFinite(n)
        ? n
        : padrao;
}


function formatar(valor, casas = 1) {
    return Number(valor).toLocaleString(
        "pt-BR",
        {
            minimumFractionDigits: casas,
            maximumFractionDigits: casas
        }
    );
}


function slug(texto) {
    return String(texto || "")
        .trim()
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") ||
        "mesa_ender5";
}


function parametrosMesa() {
    return {
        largura:
            Math.max(
                50,
                numero(
                    els.mesaLargura.value,
                    ENDER5.largura
                )
            ),

        profundidade:
            Math.max(
                50,
                numero(
                    els.mesaProfundidade.value,
                    ENDER5.profundidade
                )
            ),

        altura:
            Math.max(
                20,
                numero(
                    els.mesaAltura.value,
                    ENDER5.altura
                )
            ),

        espacamento:
            Math.max(
                0,
                numero(
                    els.espacamento.value,
                    5
                )
            ),

        margemSegura:
            Math.max(
                0,
                numero(
                    els.margemBorda.value,
                    40
                )
            ),

        margemFisica:
            MARGEM_FISICA_MINIMA_MM,

        permitirRotacao:
            els.permitirRotacao.checked
    };
}


function criarMaterialModelo() {
    return new THREE.MeshStandardMaterial({
        color: 0xe17d01,
        roughness: 0.62,
        metalness: 0.02,
        side: THREE.DoubleSide
    });
}


function aplicarMaterialSelecao() {
    for (const modelo of modelos) {
        if (!modelo.mesh) continue;

        modelo.mesh.material.color.setHex(
            modelo.id === selecionadoId
                ? 0x531c33
                : 0xe17d01
        );
    }
}


function prepararGeometria(geometry) {
    /*
        STLLoader normalmente já fornece normais.
        Recalculá-las em todos os arquivos, especialmente STL ASCII grandes,
        aumenta bastante o tempo e a memória consumida no navegador.
    */
    if (!geometry.getAttribute("normal")) {
        geometry.computeVertexNormals();
    }

    geometry.computeBoundingBox();

    const box =
        geometry.boundingBox;

    if (!box) {
        throw new Error(
            "Não foi possível calcular as dimensões do STL."
        );
    }

    const center =
        new THREE.Vector3();

    box.getCenter(center);

    geometry.translate(
        -center.x,
        -center.y,
        -box.min.z
    );

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const boxFinal =
        geometry.boundingBox;

    const size =
        new THREE.Vector3();

    boxFinal.getSize(size);

    if (
        size.x <= 0 ||
        size.y <= 0 ||
        size.z < 0
    ) {
        throw new Error(
            "O STL possui dimensões inválidas."
        );
    }

    return {
        geometry,
        size
    };
}


function criarModelo(
    geometry,
    nome,
    origem = null
) {
    const preparado =
        prepararGeometria(
            geometry
        );

    const mesh =
        new THREE.Mesh(
            preparado.geometry,
            criarMaterialModelo()
        );

    mesh.userData.modeloId =
        proximoId;

    const modelo = {
        id: proximoId++,
        nome,
        origem,

        geometry:
            preparado.geometry,

        mesh,

        sizeOriginal: {
            x: preparado.size.x,
            y: preparado.size.y,
            z: preparado.size.z
        },

        ativo: true,

        plate: 0,
        x: 0,
        y: 0,
        rotation: 0,
        zona: "prioritaria",

        erro: null
    };

    modelos.push(modelo);

    return modelo;
}


async function carregarPasta(files) {
    const todos =
        Array.from(files || []);

    const lista =
        todos.filter(
            file =>
                file.name
                    .toLowerCase()
                    .endsWith(".stl")
        );

    if (!todos.length) return;

    if (!lista.length) {
        els.arquivosInfo.textContent =
            "A pasta selecionada não contém arquivos STL.";

        return;
    }

    const caminhoRelativo =
        lista[0]
            .webkitRelativePath ||
        lista[0].name;

    const nomePasta =
        caminhoRelativo.includes("/")
            ? caminhoRelativo.split("/")[0]
            : "pasta selecionada";

    limparProjeto();

    els.statusTopo.textContent =
        "Carregando pasta...";

    let carregados = 0;
    let erros = 0;
    const errosDetalhados = [];

    for (const file of lista) {
        try {
            const buffer =
                await file.arrayBuffer();

            const geometry =
                loader.parse(buffer);

            const nomeRelativo =
                file.webkitRelativePath ||
                file.name;

            criarModelo(
                geometry,
                file.name.replace(
                    /\.stl$/i,
                    ""
                ),
                nomeRelativo
            );

            carregados++;
        } catch (erro) {
            console.error(
                file.name,
                erro
            );

            erros++;
            errosDetalhados.push(
                `${file.name}: ${erro?.message || "erro desconhecido"}`
            );
        }
    }

    if (carregados) {
        organizarAutomaticamente();
    } else {
        atualizarInterface();
    }

    const ignorados =
        todos.length -
        lista.length;

    els.arquivosInfo.textContent =
        `${nomePasta} · ${carregados} STL` +
        (
            ignorados
                ? ` · ${ignorados} arquivo(s) ignorado(s)`
                : ""
        ) +
        (
            erros
                ? ` · ${erros} com erro`
                : ""
        );

    els.statusTopo.textContent =
        `${modelos.length} modelo(s)`;

    if (errosDetalhados.length) {
        console.warn(
            "Arquivos STL que não puderam ser importados:",
            errosDetalhados
        );
    }
}

function dimensoesRotacionadas(
    modelo,
    rotacao
) {
    const angulo =
        (
            (
                Math.round(
                    rotacao / 90
                )
                % 4
            ) +
            4
        ) % 4;

    if (
        angulo === 1 ||
        angulo === 3
    ) {
        return {
            x: modelo.sizeOriginal.y,
            y: modelo.sizeOriginal.x
        };
    }

    return {
        x: modelo.sizeOriginal.x,
        y: modelo.sizeOriginal.y
    };
}


function opcoesOrientacao(modelo, permitir) {
    const opcoes = [
        {
            rotation: 0,
            ...dimensoesRotacionadas(
                modelo,
                0
            )
        }
    ];

    if (
        permitir &&
        Math.abs(
            modelo.sizeOriginal.x -
            modelo.sizeOriginal.y
        ) > 0.01
    ) {
        opcoes.push({
            rotation: 90,
            ...dimensoesRotacionadas(
                modelo,
                90
            )
        });
    }

    return opcoes;
}


/*
    Empacotamento centrado com duas prioridades:

    1. Área prioritária central:
       todos os modelos são tentados primeiro dentro do quadro laranja.

    2. Área física completa:
       somente modelos que não couberam na área prioritária podem ocupar
       a faixa externa.

    A busca usa retângulos envolventes XY e posições candidatas ao redor
    do centro e das peças já posicionadas. Assim o preenchimento cresce
    do centro para fora, em vez de começar por um canto.
*/
function empacotarModelos() {
    const p =
        parametrosMesa();

    const fisica = {
        minX:
            p.margemFisica,

        maxX:
            p.largura -
            p.margemFisica,

        minY:
            p.margemFisica,

        maxY:
            p.profundidade -
            p.margemFisica
    };

    const prioritaria = {
        minX:
            Math.max(
                fisica.minX,
                p.margemSegura
            ),

        maxX:
            Math.min(
                fisica.maxX,
                p.largura -
                p.margemSegura
            ),

        minY:
            Math.max(
                fisica.minY,
                p.margemSegura
            ),

        maxY:
            Math.min(
                fisica.maxY,
                p.profundidade -
                p.margemSegura
            )
    };

    const larguraFisica =
        fisica.maxX -
        fisica.minX;

    const profundidadeFisica =
        fisica.maxY -
        fisica.minY;

    if (
        larguraFisica <= 0 ||
        profundidadeFisica <= 0
    ) {
        return {
            plates: [],
            invalidos:
                modelos.filter(
                    modelo =>
                        modelo.ativo
                )
        };
    }

    const ativos =
        modelos
            .filter(
                modelo =>
                    modelo.ativo
            )
            .sort(
                (a, b) => {
                    const areaA =
                        a.sizeOriginal.x *
                        a.sizeOriginal.y;

                    const areaB =
                        b.sizeOriginal.x *
                        b.sizeOriginal.y;

                    if (
                        Math.abs(
                            areaB -
                            areaA
                        ) > 0.001
                    ) {
                        return (
                            areaB -
                            areaA
                        );
                    }

                    return (
                        Math.max(
                            b.sizeOriginal.x,
                            b.sizeOriginal.y
                        ) -
                        Math.max(
                            a.sizeOriginal.x,
                            a.sizeOriginal.y
                        )
                    );
                }
            );

    const plates = [];
    const invalidos = [];

    function larguraRegiao(regiao) {
        return (
            regiao.maxX -
            regiao.minX
        );
    }

    function alturaRegiao(regiao) {
        return (
            regiao.maxY -
            regiao.minY
        );
    }

    function centroRegiao(regiao) {
        return {
            x:
                (
                    regiao.minX +
                    regiao.maxX
                ) / 2,

            y:
                (
                    regiao.minY +
                    regiao.maxY
                ) / 2
        };
    }

    function retanguloPosicao(
        x,
        y,
        largura,
        profundidade
    ) {
        return {
            minX:
                x -
                largura / 2,

            maxX:
                x +
                largura / 2,

            minY:
                y -
                profundidade / 2,

            maxY:
                y +
                profundidade / 2,

            x,
            y,
            largura,
            profundidade
        };
    }

    function cabeNaRegiao(
        retangulo,
        regiao
    ) {
        const eps = 0.0001;

        return (
            retangulo.minX >=
                regiao.minX -
                eps &&
            retangulo.maxX <=
                regiao.maxX +
                eps &&
            retangulo.minY >=
                regiao.minY -
                eps &&
            retangulo.maxY <=
                regiao.maxY +
                eps
        );
    }

    function colide(
        retangulo,
        existentes
    ) {
        const gap =
            p.espacamento;

        for (const item of existentes) {
            const outro =
                item.retangulo;

            const separado =
                retangulo.maxX +
                    gap <=
                    outro.minX ||
                retangulo.minX >=
                    outro.maxX +
                    gap ||
                retangulo.maxY +
                    gap <=
                    outro.minY ||
                retangulo.minY >=
                    outro.maxY +
                    gap;

            if (!separado) {
                return true;
            }
        }

        return false;
    }

    function areaForaDaPrioritaria(
        retangulo
    ) {
        if (
            larguraRegiao(
                prioritaria
            ) <= 0 ||
            alturaRegiao(
                prioritaria
            ) <= 0
        ) {
            return (
                retangulo.largura *
                retangulo.profundidade
            );
        }

        const interW =
            Math.max(
                0,
                Math.min(
                    retangulo.maxX,
                    prioritaria.maxX
                ) -
                Math.max(
                    retangulo.minX,
                    prioritaria.minX
                )
            );

        const interH =
            Math.max(
                0,
                Math.min(
                    retangulo.maxY,
                    prioritaria.maxY
                ) -
                Math.max(
                    retangulo.minY,
                    prioritaria.minY
                )
            );

        return (
            retangulo.largura *
            retangulo.profundidade -
            interW *
            interH
        );
    }

    function limitesConjunto(
        existentes,
        candidato
    ) {
        const todos =
            candidato
                ? [
                    ...existentes.map(
                        item =>
                            item.retangulo
                    ),
                    candidato
                ]
                : existentes.map(
                    item =>
                        item.retangulo
                );

        if (!todos.length) {
            return null;
        }

        return {
            minX:
                Math.min(
                    ...todos.map(
                        r => r.minX
                    )
                ),

            maxX:
                Math.max(
                    ...todos.map(
                        r => r.maxX
                    )
                ),

            minY:
                Math.min(
                    ...todos.map(
                        r => r.minY
                    )
                ),

            maxY:
                Math.max(
                    ...todos.map(
                        r => r.maxY
                    )
                )
        };
    }

    function candidatosEixo(
        tamanho,
        regiao,
        existentes,
        eixo
    ) {
        const min =
            eixo === "x"
                ? regiao.minX
                : regiao.minY;

        const max =
            eixo === "x"
                ? regiao.maxX
                : regiao.maxY;

        const centro =
            (
                min +
                max
            ) / 2;

        const valores =
            new Set([
                centro,
                min +
                    tamanho / 2,
                max -
                    tamanho / 2
            ]);

        for (const item of existentes) {
            const r =
                item.retangulo;

            const rMin =
                eixo === "x"
                    ? r.minX
                    : r.minY;

            const rMax =
                eixo === "x"
                    ? r.maxX
                    : r.maxY;

            const rCentro =
                (
                    rMin +
                    rMax
                ) / 2;

            valores.add(
                rCentro
            );

            valores.add(
                rMin -
                    p.espacamento -
                    tamanho / 2
            );

            valores.add(
                rMax +
                    p.espacamento +
                    tamanho / 2
            );

            valores.add(
                rMin +
                    tamanho / 2
            );

            valores.add(
                rMax -
                    tamanho / 2
            );
        }

        return [
            ...valores
        ];
    }

    function scoreCandidato(
        retangulo,
        existentes,
        regiao,
        modo
    ) {
        const centro =
            centroRegiao(
                regiao
            );

        const limites =
            limitesConjunto(
                existentes,
                retangulo
            );

        const centroGrupoX =
            (
                limites.minX +
                limites.maxX
            ) / 2;

        const centroGrupoY =
            (
                limites.minY +
                limites.maxY
            ) / 2;

        const distanciaCentro =
            Math.hypot(
                centroGrupoX -
                    centro.x,
                centroGrupoY -
                    centro.y
            );

        const areaEnvelope =
            (
                limites.maxX -
                limites.minX
            ) *
            (
                limites.maxY -
                limites.minY
            );

        const fora =
            modo ===
            "prioritaria"
                ? 0
                : areaForaDaPrioritaria(
                    retangulo
                );

        /*
            Fora da área prioritária recebe penalidade forte.
            O desempate procura manter o conjunto compacto e centrado.
        */
        return (
            fora *
                10000 +
            distanciaCentro *
                100 +
            areaEnvelope
        );
    }

    function encontrarMelhorPosicao(
        modelo,
        regiao,
        existentes,
        modo
    ) {
        if (
            larguraRegiao(
                regiao
            ) <= 0 ||
            alturaRegiao(
                regiao
            ) <= 0
        ) {
            return null;
        }

        let melhor = null;

        const opcoes =
            opcoesOrientacao(
                modelo,
                p.permitirRotacao
            );

        for (const opcao of opcoes) {
            if (
                opcao.x >
                    larguraRegiao(
                        regiao
                    ) +
                    0.0001 ||
                opcao.y >
                    alturaRegiao(
                        regiao
                    ) +
                    0.0001
            ) {
                continue;
            }

            const xs =
                candidatosEixo(
                    opcao.x,
                    regiao,
                    existentes,
                    "x"
                );

            const ys =
                candidatosEixo(
                    opcao.y,
                    regiao,
                    existentes,
                    "y"
                );

            for (const x of xs) {
                for (const y of ys) {
                    const retangulo =
                        retanguloPosicao(
                            x,
                            y,
                            opcao.x,
                            opcao.y
                        );

                    if (
                        !cabeNaRegiao(
                            retangulo,
                            regiao
                        ) ||
                        colide(
                            retangulo,
                            existentes
                        )
                    ) {
                        continue;
                    }

                    const score =
                        scoreCandidato(
                            retangulo,
                            existentes,
                            regiao,
                            modo
                        );

                    if (
                        !melhor ||
                        score <
                            melhor.score
                    ) {
                        melhor = {
                            x,
                            y,
                            rotation:
                                opcao.rotation,

                            retangulo,
                            score
                        };
                    }
                }
            }
        }

        return melhor;
    }

    function modeloCabeFisicamente(
        modelo
    ) {
        if (
            modelo.sizeOriginal.z >
            p.altura +
            0.0001
        ) {
            return false;
        }

        return opcoesOrientacao(
            modelo,
            p.permitirRotacao
        ).some(
            opcao =>
                opcao.x <=
                    larguraFisica +
                    0.0001 &&
                opcao.y <=
                    profundidadeFisica +
                    0.0001
        );
    }

    function colocar(
        plate,
        modelo,
        posicao,
        zona
    ) {
        modelo.plate =
            plate.index;

        modelo.rotation =
            posicao.rotation;

        modelo.x =
            posicao.x;

        modelo.y =
            posicao.y;

        modelo.zona =
            zona;

        modelo.erro =
            null;

        const item = {
            modelo,
            retangulo:
                posicao.retangulo,
            zona
        };

        plate.itens.push(
            item
        );

        plate.modelos.push(
            modelo
        );
    }

    const restantesValidos = [];

    for (const modelo of ativos) {
        modelo.erro = null;

        if (
            !modeloCabeFisicamente(
                modelo
            )
        ) {
            modelo.erro =
                "Não cabe na mesa";

            invalidos.push(
                modelo
            );
        } else {
            restantesValidos.push(
                modelo
            );
        }
    }

    let restantes =
        restantesValidos;

    while (
        restantes.length
    ) {
        const plate = {
            index:
                plates.length,

            itens: [],
            modelos: []
        };

        plates.push(
            plate
        );

        /*
            PASSO 1:
            percorre TODOS os modelos restantes e tenta preencher o quadro
            prioritário central antes de usar qualquer faixa externa.
        */
        const foraDaPrioridade = [];

        for (const modelo of restantes) {
            const posicao =
                encontrarMelhorPosicao(
                    modelo,
                    prioritaria,
                    plate.itens,
                    "prioritaria"
                );

            if (posicao) {
                colocar(
                    plate,
                    modelo,
                    posicao,
                    "prioritaria"
                );
            } else {
                foraDaPrioridade.push(
                    modelo
                );
            }
        }

        /*
            PASSO 2:
            somente agora os modelos que não couberam dentro do quadro
            prioritário podem usar a área física completa.
        */
        const naoCouberam = [];

        for (
            const modelo
            of foraDaPrioridade
        ) {
            const posicao =
                encontrarMelhorPosicao(
                    modelo,
                    fisica,
                    plate.itens,
                    "externa"
                );

            if (posicao) {
                colocar(
                    plate,
                    modelo,
                    posicao,
                    "externa"
                );
            } else {
                naoCouberam.push(
                    modelo
                );
            }
        }

        /*
            Proteção contra loop infinito. Em condições normais, qualquer
            modelo validado individualmente deve caber numa mesa vazia.
        */
        if (
            !plate.modelos.length &&
            naoCouberam.length
        ) {
            const modelo =
                naoCouberam.shift();

            modelo.erro =
                "Não foi possível organizar";

            invalidos.push(
                modelo
            );
        }

        restantes =
            naoCouberam;
    }

    return {
        plates,
        invalidos
    };
}

function aplicarPosicaoModelo(modelo) {
    const p =
        parametrosMesa();

    modelo.mesh.rotation.z =
        THREE.MathUtils.degToRad(
            modelo.rotation
        );

    /*
        Coordenadas do editor:
        0..largura e 0..profundidade.

        Cena Three.js:
        mesa centralizada em 0,0.
    */
    modelo.mesh.position.set(
        modelo.x -
            p.largura / 2,

        modelo.y -
            p.profundidade / 2,

        0
    );
}



function limitesModeloNaMesa(modelo) {
    const d =
        dimensoesRotacionadas(
            modelo,
            modelo.rotation
        );

    return {
        minX: modelo.x - d.x / 2,
        maxX: modelo.x + d.x / 2,
        minY: modelo.y - d.y / 2,
        maxY: modelo.y + d.y / 2
    };
}



function diagnosticoMesa(plateIndex) {
    const p =
        parametrosMesa();

    const itens =
        modelos.filter(
            m =>
                m.ativo &&
                !m.erro &&
                m.plate === plateIndex
        );

    if (!itens.length) {
        return {
            cheia: false,
            quantidade: 0,
            limites: null
        };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const modelo of itens) {
        const l =
            limitesModeloNaMesa(
                modelo
            );

        minX =
            Math.min(
                minX,
                l.minX
            );

        maxX =
            Math.max(
                maxX,
                l.maxX
            );

        minY =
            Math.min(
                minY,
                l.minY
            );

        maxY =
            Math.max(
                maxY,
                l.maxY
            );
    }

    const safeMinX =
        p.margemSegura;

    const safeMaxX =
        p.largura -
        p.margemSegura;

    const safeMinY =
        p.margemSegura;

    const safeMaxY =
        p.profundidade -
        p.margemSegura;

    const cheia =
        itens.some(
            modelo =>
                modelo.zona ===
                "externa"
        ) ||
        minX < safeMinX ||
        maxX > safeMaxX ||
        minY < safeMinY ||
        maxY > safeMaxY;

    return {
        cheia,
        quantidade:
            itens.length,

        limites: {
            minX,
            maxX,
            minY,
            maxY,
            largura:
                maxX -
                minX,
            profundidade:
                maxY -
                minY
        },

        areaSegura: {
            largura:
                Math.max(
                    0,
                    p.largura -
                    2 *
                    p.margemSegura
                ),

            profundidade:
                Math.max(
                    0,
                    p.profundidade -
                    2 *
                    p.margemSegura
                )
        }
    };
}


function atualizarAlertaMesa() {
    const diagnostico =
        diagnosticoMesa(
            mesaAtual
        );

    els.alertaMesaCheia.hidden =
        !diagnostico.cheia;

    if (
        diagnostico.cheia &&
        diagnostico.limites
    ) {
        els.alertaMesaTexto.textContent =
            `O quadro prioritário de ` +
            `${formatar(
                diagnostico.areaSegura.largura,
                0
            )} × ` +
            `${formatar(
                diagnostico.areaSegura.profundidade,
                0
            )} mm foi preenchido primeiro. ` +
            `Alguns modelos precisaram usar a faixa externa da mesa. ` +
            `Podem ocorrer problemas de adesão ou qualidade próximos às bordas.`;
    }
}

function organizarAutomaticamente() {
    if (
        !modelos.some(
            modelo =>
                modelo.ativo
        )
    ) {
        totalMesas = 1;
        mesaAtual = 0;

        atualizarCena();
        atualizarInterface();

        return;
    }

    const resultado =
        empacotarModelos();

    totalMesas =
        Math.max(
            1,
            resultado.plates.length
        );

    mesaAtual =
        Math.min(
            mesaAtual,
            totalMesas - 1
        );

    if (mesaAtual < 0) {
        mesaAtual = 0;
    }

    /*
        O novo empacotador já cresce a partir do centro:
        primeiro dentro da área prioritária e somente depois
        na faixa externa da mesa.
    */
    atualizarCena();
    atualizarInterface();
}


function reconstruirMesaVisual() {
    if (mesaVisual) {
        grupoMesa.remove(
            mesaVisual
        );

        mesaVisual.traverse(
            obj => {
                obj.geometry?.dispose?.();
                obj.material?.dispose?.();
            }
        );
    }

    const p =
        parametrosMesa();

    mesaVisual =
        new THREE.Group();

    const planeGeometry =
        new THREE.PlaneGeometry(
            p.largura,
            p.profundidade
        );

    const planeMaterial =
        new THREE.MeshBasicMaterial({
            color: 0xf5f0ea,
            transparent: true,
            opacity: 0.80,
            side: THREE.DoubleSide
        });

    const plane =
        new THREE.Mesh(
            planeGeometry,
            planeMaterial
        );

    plane.position.z =
        -0.12;

    mesaVisual.add(
        plane
    );

    const shape = [
        new THREE.Vector3(
            -p.largura / 2,
            -p.profundidade / 2,
            0
        ),
        new THREE.Vector3(
            p.largura / 2,
            -p.profundidade / 2,
            0
        ),
        new THREE.Vector3(
            p.largura / 2,
            p.profundidade / 2,
            0
        ),
        new THREE.Vector3(
            -p.largura / 2,
            p.profundidade / 2,
            0
        ),
        new THREE.Vector3(
            -p.largura / 2,
            -p.profundidade / 2,
            0
        )
    ];

    const lineGeometry =
        new THREE.BufferGeometry()
            .setFromPoints(
                shape
            );

    const line =
        new THREE.Line(
            lineGeometry,
            new THREE.LineBasicMaterial({
                color: 0x531c33
            })
        );

    line.position.z =
        0.02;

    mesaVisual.add(
        line
    );

    /*
        Área segura recomendada, centralizada.
        Com Ender 5 e margem 40 mm: 140 × 140 mm.
    */
    const safeW =
        Math.max(
            0,
            p.largura -
            2 * p.margemSegura
        );

    const safeH =
        Math.max(
            0,
            p.profundidade -
            2 * p.margemSegura
        );

    if (
        safeW > 0 &&
        safeH > 0
    ) {
        const safePoints = [
            new THREE.Vector3(-safeW/2, -safeH/2, 0.03),
            new THREE.Vector3( safeW/2, -safeH/2, 0.03),
            new THREE.Vector3( safeW/2,  safeH/2, 0.03),
            new THREE.Vector3(-safeW/2,  safeH/2, 0.03),
            new THREE.Vector3(-safeW/2, -safeH/2, 0.03)
        ];

        const safeGeometry =
            new THREE.BufferGeometry()
                .setFromPoints(
                    safePoints
                );

        const safeLine =
            new THREE.Line(
                safeGeometry,
                new THREE.LineBasicMaterial({
                    color: 0xe17d01
                })
            );

        mesaVisual.add(
            safeLine
        );
    }

    const divisions =
        Math.max(
            4,
            Math.round(
                Math.max(
                    p.largura,
                    p.profundidade
                ) / 10
            )
        );

    const grid =
        new THREE.GridHelper(
            Math.max(
                p.largura,
                p.profundidade
            ),
            divisions,
            0x9b878f,
            0xd4ccc7
        );

    grid.rotation.x =
        Math.PI / 2;

    grid.position.z =
        -0.03;

    mesaVisual.add(
        grid
    );

    grupoMesa.add(
        mesaVisual
    );

    els.dimensaoMesaTitulo.textContent =
        `${formatar(p.largura, 0)} × ${formatar(p.profundidade, 0)} mm`;
}


function atualizarCena() {
    reconstruirMesaVisual();

    while (
        grupoModelos.children.length
    ) {
        grupoModelos.remove(
            grupoModelos.children[0]
        );
    }

    for (const modelo of modelos) {
        aplicarPosicaoModelo(
            modelo
        );

        modelo.mesh.visible =
            modelo.ativo &&
            !modelo.erro &&
            modelo.plate ===
                mesaAtual;

        if (
            modelo.mesh.visible
        ) {
            grupoModelos.add(
                modelo.mesh
            );
        }
    }

    aplicarMaterialSelecao();

    atualizarCamera();
}


function atualizarCamera() {
    const p =
        parametrosMesa();

    const maior =
        Math.max(
            p.largura,
            p.profundidade
        );

    camera.position.set(
        maior * 0.72,
        -maior * 0.86,
        maior * 0.78
    );

    controls.target.set(
        0,
        0,
        12
    );

    camera.near =
        0.1;

    camera.far =
        Math.max(
            2000,
            maior * 20
        );

    camera.updateProjectionMatrix();
    controls.update();
}


function modeloSelecionado() {
    return modelos.find(
        m =>
            m.id === selecionadoId
    ) || null;
}


function selecionarModelo(id) {
    selecionadoId =
        modelos.some(
            m => m.id === id
        )
            ? id
            : null;

    const modelo =
        modeloSelecionado();

    if (
        modelo &&
        modelo.ativo &&
        !modelo.erro
    ) {
        mesaAtual =
            modelo.plate;

        atualizarCena();
    }

    atualizarInterface();
}


function atualizarEditorSelecao() {
    const modelo =
        modeloSelecionado();

    els.semSelecao.hidden =
        Boolean(modelo);

    els.editorModelo.hidden =
        !modelo;

    if (!modelo) {
        els.selecionadoIndice.textContent =
            "—";

        return;
    }

    els.selecionadoIndice.textContent =
        `#${modelo.id}`;

    els.modeloX.value =
        formatar(
            modelo.x,
            1
        )
            .replace(
                ".",
                ""
            )
            .replace(
                ",",
                "."
            );

    els.modeloY.value =
        formatar(
            modelo.y,
            1
        )
            .replace(
                ".",
                ""
            )
            .replace(
                ",",
                "."
            );

    els.modeloRotacao.value =
        String(
            (
                (
                    modelo.rotation
                    % 360
                ) +
                360
            ) % 360
        );

    els.modeloX.disabled =
        !modelo.ativo;

    els.modeloY.disabled =
        !modelo.ativo;

    els.modeloRotacao.disabled =
        !modelo.ativo;

    els.btnAlternarMesa.textContent =
        modelo.ativo
            ? "Excluir da mesa"
            : "Incluir na mesa";

    els.btnAlternarMesa.classList.toggle(
        "inativo",
        !modelo.ativo
    );
}


function atualizarListaModelos() {
    els.listaModelos.innerHTML =
        "";

    if (!modelos.length) {
        els.listaModelos.innerHTML =
            `
            <div class="lista-vazia">
                Nenhum STL adicionado.
            </div>
            `;

        return;
    }

    for (const modelo of modelos) {
        const item =
            document.createElement(
                "div"
            );

        item.className =
            "modelo-item" +
            (
                modelo.id ===
                selecionadoId
                    ? " selecionado"
                    : ""
            ) +
            (
                modelo.erro
                    ? " erro"
                    : ""
            );

        const d =
            dimensoesRotacionadas(
                modelo,
                modelo.rotation
            );

        item.classList.toggle(
            "excluido",
            !modelo.ativo
        );

        item.innerHTML = `
            <div class="modelo-item-texto">
                <strong>${modelo.nome}</strong>

                <span>
                    ${formatar(d.x, 1)} ×
                    ${formatar(d.y, 1)} ×
                    ${formatar(modelo.sizeOriginal.z, 1)} mm
                    ${
                        modelo.ativo &&
                        !modelo.erro
                            ? ` · ${
                                modelo.zona === "prioritaria"
                                    ? "área prioritária"
                                    : "faixa externa"
                            }`
                            : ""
                    }
                </span>
            </div>

            <div class="modelo-item-controles">
                <label class="modelo-na-mesa">
                    <input
                        type="checkbox"
                        data-modelo-id="${modelo.id}"
                        ${modelo.ativo ? "checked" : ""}
                    >
                    <span>Na mesa</span>
                </label>

                <div class="modelo-item-badge">
                    ${
                        !modelo.ativo
                            ? "FORA"
                            : modelo.erro
                                ? "ERRO"
                                : `M${modelo.plate + 1}`
                    }
                </div>
            </div>
        `;

        item.addEventListener(
            "click",
            () =>
                selecionarModelo(
                    modelo.id
                )
        );

        const check =
            item.querySelector(
                'input[type="checkbox"]'
            );

        check.addEventListener(
            "click",
            evento =>
                evento.stopPropagation()
        );

        check.addEventListener(
            "change",
            evento => {
                evento.stopPropagation();

                alternarModeloNaMesa(
                    modelo.id,
                    check.checked
                );
            }
        );

        els.listaModelos.appendChild(
            item
        );
    }
}


function atualizarNavegacaoMesas() {
    const mesasComModelos =
        Math.max(
            1,
            totalMesas
        );

    els.indicadorMesa.textContent =
        `Mesa ${mesaAtual + 1} / ${mesasComModelos}`;

    els.btnMesaAnterior.disabled =
        mesaAtual <= 0;

    els.btnMesaProxima.disabled =
        mesaAtual >=
        mesasComModelos - 1;

    const naMesa =
        modelos.filter(
            m =>
                m.ativo &&
                !m.erro &&
                m.plate ===
                    mesaAtual
        );

    els.ocupacaoMesa.textContent =
        `${naMesa.length} ${
            naMesa.length === 1
                ? "modelo"
                : "modelos"
        }`;

    atualizarAlertaMesa();
}


function atualizarInterface() {
    const tem =
        modelos.length > 0;

    const ativos =
        modelos.filter(
            modelo =>
                modelo.ativo
        );

    const temAtivos =
        ativos.length > 0;

    els.placeholder.hidden =
        temAtivos;

    els.btnOrganizar.disabled =
        !temAtivos;

    els.btnBaixarMesa.disabled =
        !temAtivos ||
        !modelos.some(
            m =>
                m.ativo &&
                !m.erro &&
                m.plate ===
                    mesaAtual
        );

    els.btnBaixarTodas.disabled =
        !temAtivos ||
        !modelos.some(
            m =>
                m.ativo &&
                !m.erro
        );

    els.btnLimpar.disabled =
        !tem;

    els.qtdModelos.textContent =
        String(
            modelos.length
        );

    els.qtdMesas.textContent =
        temAtivos
            ? String(
                Math.max(
                    1,
                    totalMesas
                )
            )
            : "0";

    els.arquivosInfo.textContent =
        tem
            ? `${modelos.length} modelo(s) no projeto`
            : "Nenhuma pasta selecionada.";

    atualizarListaModelos();
    atualizarEditorSelecao();
    atualizarNavegacaoMesas();

    els.statusTopo.textContent =
        tem
            ? `${ativos.length}/${modelos.length} na mesa · ${
                temAtivos
                    ? Math.max(1, totalMesas)
                    : 0
            } mesa(s)`
            : "Mesa vazia";
}



function alternarModeloNaMesa(
    id,
    ativoDesejado = null
) {
    const modelo =
        modelos.find(
            item =>
                item.id === id
        );

    if (!modelo) return;

    modelo.ativo =
        ativoDesejado === null
            ? !modelo.ativo
            : Boolean(
                ativoDesejado
            );

    modelo.erro = null;

    /*
        Qualquer alteração de participação invalida o arranjo anterior.
        Reorganizamos automaticamente todos os modelos ativos.
    */
    if (
        modelos.some(
            item =>
                item.ativo
        )
    ) {
        organizarAutomaticamente();
    } else {
        totalMesas = 1;
        mesaAtual = 0;

        atualizarCena();
        atualizarInterface();
    }

    selecionarModelo(
        modelo.id
    );
}


function alternarSelecionadoNaMesa() {
    const modelo =
        modeloSelecionado();

    if (!modelo) return;

    alternarModeloNaMesa(
        modelo.id
    );
}

function duplicarSelecionado() {
    const modelo =
        modeloSelecionado();

    if (!modelo) return;

    const cloneGeometry =
        modelo.geometry.clone();

    const novo =
        criarModelo(
            cloneGeometry,
            `${modelo.nome} - cópia`,
            modelo.origem
        );

    novo.ativo =
        modelo.ativo;

    selecionadoId =
        novo.id;

    organizarAutomaticamente();
}


function removerSelecionado() {
    const modelo =
        modeloSelecionado();

    if (!modelo) return;

    const index =
        modelos.findIndex(
            m => m.id === modelo.id
        );

    if (index < 0) return;

    grupoModelos.remove(
        modelo.mesh
    );

    modelo.geometry.dispose();
    modelo.mesh.material.dispose();

    modelos.splice(
        index,
        1
    );

    selecionadoId =
        null;

    if (
        modelos.some(
            item =>
                item.ativo
        )
    ) {
        organizarAutomaticamente();
    } else {
        totalMesas = 1;
        mesaAtual = 0;
        atualizarCena();
        atualizarInterface();
    }
}


function editarModeloSelecionado() {
    const modelo =
        modeloSelecionado();

    if (!modelo) return;

    const p =
        parametrosMesa();

    modelo.x =
        Math.max(
            0,
            Math.min(
                p.largura,
                numero(
                    els.modeloX.value,
                    modelo.x
                )
            )
        );

    modelo.y =
        Math.max(
            0,
            Math.min(
                p.profundidade,
                numero(
                    els.modeloY.value,
                    modelo.y
                )
            )
        );

    modelo.rotation =
        numero(
            els.modeloRotacao.value,
            modelo.rotation
        );

    aplicarPosicaoModelo(
        modelo
    );

    atualizarListaModelos();
}


function grupoParaExportar(plateIndex) {
    const group =
        new THREE.Group();

    for (const modelo of modelos) {
        if (
            !modelo.ativo ||
            modelo.erro ||
            modelo.plate !==
                plateIndex
        ) {
            continue;
        }

        const clone =
            new THREE.Mesh(
                modelo.geometry,
                new THREE.MeshBasicMaterial()
            );

        clone.position.copy(
            modelo.mesh.position
        );

        clone.rotation.copy(
            modelo.mesh.rotation
        );

        clone.scale.copy(
            modelo.mesh.scale
        );

        clone.updateMatrixWorld(
            true
        );

        group.add(
            clone
        );
    }

    group.updateMatrixWorld(
        true
    );

    return group;
}


function stlDaMesa(plateIndex) {
    const group =
        grupoParaExportar(
            plateIndex
        );

    if (!group.children.length) {
        throw new Error(
            "Esta mesa não possui modelos."
        );
    }

    const stl =
        exporter.parse(
            group,
            {
                binary: false
            }
        );

    for (
        const child
        of group.children
    ) {
        child.material.dispose();
    }

    return stl;
}


function baixarBlob(blob, nome) {
    const url =
        URL.createObjectURL(
            blob
        );

    const a =
        document.createElement(
            "a"
        );

    a.href =
        url;

    a.download =
        nome;

    document.body.appendChild(
        a
    );

    a.click();
    a.remove();

    setTimeout(
        () =>
            URL.revokeObjectURL(
                url
            ),
        1500
    );
}


function baixarMesaAtual() {
    try {
        const stl =
            stlDaMesa(
                mesaAtual
            );

        const nome =
            slug(
                els.nomeConjunto.value
            );

        baixarBlob(
            new Blob(
                [stl],
                {
                    type: "model/stl"
                }
            ),
            `${nome}_${mesaAtual + 1}.stl`
        );
    } catch (erro) {
        console.error(erro);

        alert(
            erro?.message ||
            "Não foi possível exportar esta mesa."
        );
    }
}


async function baixarTodasMesas() {
    if (
        typeof JSZip !==
        "function"
    ) {
        alert(
            "A biblioteca ZIP não foi carregada."
        );

        return;
    }

    const zip =
        new JSZip();

    const nome =
        slug(
            els.nomeConjunto.value
        );

    let adicionadas = 0;

    for (
        let i = 0;
        i < totalMesas;
        i++
    ) {
        const modelosMesa =
            modelos.filter(
                m =>
                    m.ativo &&
                    !m.erro &&
                    m.plate === i
            );

        if (!modelosMesa.length) {
            continue;
        }

        const stl =
            stlDaMesa(i);

        zip.file(
            `${nome}_${i + 1}.stl`,
            stl
        );

        adicionadas++;
    }

    if (!adicionadas) {
        alert(
            "Não há mesas válidas para exportar."
        );

        return;
    }

    els.statusTopo.textContent =
        "Gerando ZIP...";

    const blob =
        await zip.generateAsync({
            type: "blob"
        });

    baixarBlob(
        blob,
        `${nome}.zip`
    );

    els.statusTopo.textContent =
        `${modelos.length} modelo(s) · ${totalMesas} mesa(s)`;
}


function limparProjeto() {
    for (const modelo of modelos) {
        grupoModelos.remove(
            modelo.mesh
        );

        modelo.geometry.dispose();
        modelo.mesh.material.dispose();
    }

    modelos = [];
    selecionadoId = null;
    mesaAtual = 0;
    totalMesas = 1;

    atualizarCena();
    atualizarInterface();
}


function restaurarEnder5() {
    els.mesaLargura.value =
        String(
            ENDER5.largura
        );

    els.mesaProfundidade.value =
        String(
            ENDER5.profundidade
        );

    els.mesaAltura.value =
        String(
            ENDER5.altura
        );

    if (modelos.length) {
        organizarAutomaticamente();
    } else {
        atualizarCena();
        atualizarInterface();
    }
}


function mudarMesa(delta) {
    const nova =
        mesaAtual +
        delta;

    if (
        nova < 0 ||
        nova >= totalMesas
    ) {
        return;
    }

    mesaAtual =
        nova;

    selecionadoId =
        null;

    atualizarCena();
    atualizarInterface();
}


function selecionarPorClique(evento) {
    if (!modelos.length) return;

    const rect =
        renderer.domElement
            .getBoundingClientRect();

    pointer.x =
        (
            (
                evento.clientX -
                rect.left
            ) /
            rect.width
        ) *
        2 -
        1;

    pointer.y =
        -(
            (
                evento.clientY -
                rect.top
            ) /
            rect.height
        ) *
        2 +
        1;

    raycaster.setFromCamera(
        pointer,
        camera
    );

    const meshes =
        modelos
            .filter(
                m =>
                    m.ativo &&
                    !m.erro &&
                    m.plate ===
                        mesaAtual
            )
            .map(
                m => m.mesh
            );

    const hits =
        raycaster.intersectObjects(
            meshes,
            false
        );

    if (!hits.length) {
        selecionarModelo(
            null
        );

        return;
    }

    selecionarModelo(
        hits[0]
            .object
            .userData
            .modeloId
    );
}


function inicializarThree() {
    scene =
        new THREE.Scene();

    camera =
        new THREE.PerspectiveCamera(
            42,
            1,
            0.1,
            4000
        );

    renderer =
        new THREE.WebGLRenderer({
            antialias: true,
            alpha: true
        });

    renderer.setPixelRatio(
        Math.min(
            window.devicePixelRatio ||
            1,
            2
        )
    );

    renderer.outputColorSpace =
        THREE.SRGBColorSpace;

    els.viewport.appendChild(
        renderer.domElement
    );

    controls =
        new OrbitControls(
            camera,
            renderer.domElement
        );

    controls.enableDamping =
        true;

    controls.dampingFactor =
        0.08;

    scene.add(
        new THREE.HemisphereLight(
            0xffffff,
            0x8a7c75,
            2.05
        )
    );

    const key =
        new THREE.DirectionalLight(
            0xffffff,
            2.1
        );

    key.position.set(
        120,
        -120,
        180
    );

    scene.add(
        key
    );

    const fill =
        new THREE.DirectionalLight(
            0xffe1b8,
            1.0
        );

    fill.position.set(
        -100,
        100,
        90
    );

    scene.add(
        fill
    );

    grupoMesa =
        new THREE.Group();

    grupoModelos =
        new THREE.Group();

    scene.add(
        grupoMesa
    );

    scene.add(
        grupoModelos
    );

    const resize = () => {
        const rect =
            els.viewport
                .getBoundingClientRect();

        const width =
            Math.max(
                1,
                rect.width
            );

        const height =
            Math.max(
                1,
                rect.height
            );

        renderer.setSize(
            width,
            height,
            false
        );

        camera.aspect =
            width /
            height;

        camera.updateProjectionMatrix();
    };

    const observer =
        new ResizeObserver(
            resize
        );

    observer.observe(
        els.viewport
    );

    resize();

    renderer.domElement
        .addEventListener(
            "click",
            selecionarPorClique
        );

    const animate = () => {
        controls.update();
        renderer.render(
            scene,
            camera
        );

        requestAnimationFrame(
            animate
        );
    };

    animate();

    atualizarCena();
}


async function carregarExemplos() {
    const arquivos = [
        "exemplos/cubo-20mm.stl",
        "exemplos/cilindro-30mm.stl",
        "exemplos/bloco-40x25x10.stl"
    ];

    els.statusTopo.textContent =
        "Carregando exemplos...";

    for (const caminho of arquivos) {
        try {
            const resposta =
                await fetch(
                    `${caminho}?v=${VERSION}`,
                    {
                        cache: "no-store"
                    }
                );

            if (!resposta.ok) {
                throw new Error(
                    `HTTP ${resposta.status}`
                );
            }

            const buffer =
                await resposta.arrayBuffer();

            const geometry =
                loader.parse(
                    buffer
                );

            criarModelo(
                geometry,
                caminho
                    .split("/")
                    .pop()
                    .replace(
                        /\.stl$/i,
                        ""
                    ),
                caminho
            );
        } catch (erro) {
            console.error(
                caminho,
                erro
            );
        }
    }

    organizarAutomaticamente();
}


function registrarEventos() {
    els.btnSelecionarPasta
        .addEventListener(
            "click",
            () =>
                els.pastaStl.click()
        );

    els.pastaStl
        .addEventListener(
            "change",
            () =>
                carregarPasta(
                    els.pastaStl.files
                )
        );

    els.btnCarregarExemplo
        .addEventListener(
            "click",
            carregarExemplos
        );

    els.btnOrganizar
        .addEventListener(
            "click",
            organizarAutomaticamente
        );

    els.btnRestaurarEnder
        .addEventListener(
            "click",
            restaurarEnder5
        );

    for (
        const el
        of [
            els.mesaLargura,
            els.mesaProfundidade,
            els.mesaAltura,
            els.espacamento,
            els.margemBorda
        ]
    ) {
        el.addEventListener(
            "change",
            () => {
                if (modelos.length) {
                    organizarAutomaticamente();
                } else {
                    atualizarCena();
                    atualizarInterface();
                }
            }
        );
    }

    els.permitirRotacao
        .addEventListener(
            "change",
            () => {
                if (modelos.length) {
                    organizarAutomaticamente();
                }
            }
        );

    els.btnMesaAnterior
        .addEventListener(
            "click",
            () =>
                mudarMesa(-1)
        );

    els.btnMesaProxima
        .addEventListener(
            "click",
            () =>
                mudarMesa(1)
        );

    els.modeloX
        .addEventListener(
            "change",
            editarModeloSelecionado
        );

    els.modeloY
        .addEventListener(
            "change",
            editarModeloSelecionado
        );

    els.modeloRotacao
        .addEventListener(
            "change",
            editarModeloSelecionado
        );

    els.btnAlternarMesa
        .addEventListener(
            "click",
            alternarSelecionadoNaMesa
        );

    els.btnDuplicar
        .addEventListener(
            "click",
            duplicarSelecionado
        );

    els.btnRemover
        .addEventListener(
            "click",
            removerSelecionado
        );

    els.btnBaixarMesa
        .addEventListener(
            "click",
            baixarMesaAtual
        );

    els.btnBaixarTodas
        .addEventListener(
            "click",
            baixarTodasMesas
        );

    els.btnLimpar
        .addEventListener(
            "click",
            limparProjeto
        );
}


function iniciar() {
    inicializarThree();
    registrarEventos();
    atualizarInterface();
}


iniciar();
