# Agregador de Designs 3D — NuRIA Maker

Versão `v0.5.0`.

## Fluxo por pasta

O agregador agora segue o mesmo princípio do agregador de SVGs:

```text
pasta do projeto
→ selecionar pasta
→ carregar todos os STL
→ organizar
→ exportar mesa(s)
```

O seletor lê arquivos STL da pasta e de suas subpastas. Outros tipos de arquivo
são ignorados.

## Mesa padrão — Ender 5

```text
220 × 220 × 300 mm
```

## Posicionamento centralizado

Depois de organizar os modelos, o conjunto de cada mesa é sempre deslocado para
o centro da área física de impressão.

Isso significa que uma mesa com poucas peças não fica presa ao canto inferior
esquerdo: o conjunto aparece centralizado.

## Margem segura

A margem recomendada padrão é:

```text
40 mm
```

Na Ender 5, isso corresponde a uma área preferencial central de:

```text
140 × 140 mm
```

O agregador ainda pode usar a área física restante da mesa. Quando a ocupação
ultrapassa essa área recomendada, aparece o alerta:

```text
Mesa de impressão muito cheia
```

O alerta informa que peças próximas às bordas podem sofrer problemas de adesão
ou qualidade.

A margem física mínima usada pelo algoritmo continua pequena (5 mm), pois a
mesa completa permanece disponível quando necessária.

## Visualização

A prévia mostra:

- contorno externo da mesa;
- grade;
- retângulo central da área segura recomendada;
- modelos centralizados;
- alerta quando a ocupação ultrapassa a área segura.

## Teste local

```bash
cd agregador-designs-3d-v0.2.0
python3 -m http.server 8008 > servidor.log 2>&1 &
```

## Teste recomendado

1. crie uma pasta contendo alguns STL;
2. clique em **Selecionar pasta**;
3. confirme que os modelos aparecem centralizados;
4. duplique modelos até ultrapassar a área central recomendada;
5. confirme o alerta de mesa muito cheia;
6. verifique que os modelos ainda permanecem dentro da área física de 220 × 220 mm.


## Correção v0.2.1

Foi corrigido um erro introduzido na v0.2.0 no cálculo da área física da mesa.

A propriedade correta é:

```text
p.margemFisica
```

Na versão anterior havia duas referências incorretas:

```text
p.margemFisicaFisica
```

Como essa propriedade não existia, o cálculo da largura/profundidade útil
produzia `NaN`. Os STL eram lidos corretamente, mas depois pareciam falhar
durante a organização, sendo classificados como se não coubessem na mesa.

Também foi removido o recálculo desnecessário das normais quando o STL já as
fornece. Isso melhora o carregamento de STL ASCII maiores.


## Inclusão e exclusão de modelos da mesa — v0.3.0

Cada STL carregado permanece no projeto, mas agora pode ser marcado ou
desmarcado para participar da mesa de impressão.

Na lista de modelos existe o controle:

```text
☑ Na mesa
```

Ao desmarcar:

```text
modelo continua no projeto
→ desaparece da mesa
→ deixa de participar da exportação
→ demais modelos são reorganizados automaticamente
```

Ao marcar novamente:

```text
modelo volta para a mesa
→ todas as peças ativas são reorganizadas automaticamente
```

O mesmo controle também aparece no painel **Modelo selecionado**:

```text
Excluir da mesa
Incluir na mesa
```

Isso é diferente de **Remover do projeto**, que apaga definitivamente o modelo
da sessão atual.

Modelos excluídos da mesa aparecem na lista com o estado:

```text
FORA
```

e não são considerados no cálculo de ocupação, alerta de borda ou exportação.


## Preenchimento prioritário central — v0.4.0

O algoritmo de organização foi refeito.

Na Ender 5, com margem segura de 40 mm:

```text
mesa física:       220 × 220 mm
área prioritária:  140 × 140 mm
```

A lógica agora é obrigatoriamente:

```text
1. tentar TODOS os modelos dentro da área prioritária
2. preencher o quadro central a partir do centro
3. somente os modelos que não couberem podem usar a faixa externa
4. se a mesa física também ficar cheia, criar uma nova mesa
5. repetir o mesmo processo na nova mesa
```

O posicionamento não começa mais em um canto.

O algoritmo usa posições candidatas ao redor do centro e dos modelos já
colocados, procurando manter o conjunto compacto e centralizado.

Quando um modelo precisa usar a região externa da área prioritária, ele passa a
ser identificado internamente como:

```text
faixa externa
```

e o aviso de mesa muito cheia é exibido.

A lista lateral também informa se cada modelo ficou em:

```text
área prioritária
faixa externa
```

O cálculo continua usando as caixas envolventes XY dos STL, portanto é seguro
contra sobreposição, mas ainda não realiza nesting geométrico entre silhuetas
irregulares.

## Google Analytics 4

Consulte a [documentação central de monitoramento](https://github.com/ubuntumaker-hto/ubuntumaker-hto.github.io/blob/main/docs/MONITORAMENTO.md) para ver o inventário, o painel Data Studio e as pendências administrativas.

Versão configurada para produção: **0.5.0**.

A integração usa o ID de medição `G-M36REG812P` e Consent Mode básico. O aviso oferece **Aceitar** e **Recusar**. **Preferências de cookies**, ao final da página, permite alterar a decisão. A preferência e o prefixo de cookies são exclusivos desta ferramenta. A revogação bloqueia eventos futuros e remove os cookies de estatísticas da ferramenta.

A ferramenta usa `environment: "production"`. A tag só carrega com consentimento, a página oficial <https://ubuntumaker-hto.github.io/agregador-impressao-3d/> (ou seu `index.html`) e ausência de parâmetros de consulta. Ambas as rotas usam a URL canônica e o título **Agregador de Designs 3D - NuRIA Maker**. Prévias e endereços locais ficam fora da coleta.

O módulo envia manualmente uma visualização da página com a URL canônica, sem incluir parâmetros de consulta, conteúdo inserido ou arquivos nessa visualização. O código desativa os sinais do Google e a personalização de anúncios.

A configuração efetiva da Medição otimizada ainda precisa ser conferida no fluxo web do GA4. A configuração esperada mantém a Medição otimizada, os sinais do Google, a personalização de anúncios, a coleta de dados fornecidos pelo usuário e as integrações publicitárias desativados.

Nos testes automatizados, sirva os arquivos pela interceptação de requisições do navegador. Para validar o consentimento no modo de produção simulado, intercepte a origem oficial, a tag e o endpoint do Google. Não envie eventos reais.
