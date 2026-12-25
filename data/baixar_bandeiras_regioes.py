#!/usr/bin/env python3
"""
Baixa bandeiras regionais/estaduais a partir do arquivo `regioes_para_bandeiras.json`
gerado por `gerar_cidades_mundo-v2.py`.

Fluxo:
1. Consulta a Wikidata (endpoint SPARQL) em lotes usando o `geoname_id` (propriedade P1566)
   para localizar o item oficial e sua bandeira no Wikimedia Commons (propriedade P41).
   - Opcionalmente (`--fallback-pai`), tenta buscar a bandeira da entidade administrativa
     pai (P131) quando a subdivisão não tiver P41 direto (ex.: distritos/boroughs ingleses),
     ignorando bandeiras de países soberanos e do Reino Unido/Inglaterra.
2. Consulta a API do Wikimedia Commons em lotes (`action=query&prop=imageinfo`) para obter
   a URL direta do arquivo original (SVG/raster) ou da miniatura em PNG (`--formato png`).
3. Baixa os arquivos salvando como `<output>/<id>.<ext>` (com retomada automática se o
   arquivo já existir, delay entre downloads e retry/backoff para erros 429/5xx).
4. Gera `relatorio_bandeiras.json` com resumo de baixadas, existentes, não encontradas
   (com links de busca na Wikidata/Commons) e erros.

Usa apenas a biblioteca padrão do Python (nenhuma dependência externa necessária).
"""

import argparse
import json
import mimetypes
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

WIKIDATA_SPARQL_URL = "https://query.wikidata.org/sparql"
COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php"
COMMONS_FILEPATH_URL = "https://commons.wikimedia.org/wiki/Special:FilePath/"

DEFAULT_USER_AGENT = (
    "RegionalFlagDownloader/1.0 "
    "(Python urllib; GeoNames+Wikidata flag fetcher)"
)

MIME_PARA_EXT = {
    "image/svg+xml": ".svg",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
}

EXTS_VALIDAS = {".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif"}


def chunked(lista: list, tamanho: int):
    for i in range(0, len(lista), tamanho):
        yield lista[i : i + tamanho]


def http_get_bytes(
    url: str,
    user_agent: str,
    accept: str = "*/*",
    timeout: int = 30,
    max_retries: int = 4,
) -> tuple[bytes, str]:
    """Executa GET com User-Agent, timeout e retry com backoff em 429/5xx."""
    headers = {
        "User-Agent": user_agent,
        "Accept": accept,
    }
    req = urllib.request.Request(url, headers=headers, method="GET")

    for tentativa in range(max_retries):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                content_type = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                return resp.read(), content_type
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and tentativa < max_retries - 1:
                retry_after = e.headers.get("Retry-After") if e.headers else None
                if retry_after and retry_after.strip().isdigit():
                    espera = min(float(retry_after.strip()), 60.0)
                else:
                    espera = min(1.5 * (2 ** tentativa), 30.0)
                time.sleep(espera)
                continue
            raise
        except (urllib.error.URLError, TimeoutError, OSError):
            if tentativa < max_retries - 1:
                time.sleep(min(1.5 * (2 ** tentativa), 20.0))
                continue
            raise

    raise RuntimeError(f"Falha ao acessar URL após {max_retries} tentativas: {url}")


def extrair_nome_arquivo_commons(uri: str) -> str | None:
    """Extrai e decodifica o nome do arquivo a partir de uma URI Special:FilePath."""
    if not uri:
        return None
    marcador = "/Special:FilePath/"
    if marcador in uri:
        bruto = uri.split(marcador, 1)[1].split("?", 1)[0].split("#", 1)[0]
        return urllib.parse.unquote(bruto).replace("_", " ").strip()
    return None


def extrair_qid(uri: str | None) -> str | None:
    if not uri:
        return None
    m = re.search(r"/(Q\d+)$", uri)
    return m.group(1) if m else None


def flag_titulo_para_url_fallback(nome_arquivo: str, largura_png: int | None = None) -> str:
    """Constrói URL direta Special:FilePath como fallback caso a API do Commons falhe."""
    encoded = urllib.parse.quote(nome_arquivo.replace(" ", "_"), safe="(),-_.'!")
    url = f"{COMMONS_FILEPATH_URL}{encoded}"
    if largura_png:
        url = f"{url}?width={largura_png}"
    return url


def consultar_sparql_lote(
    geoname_ids: list[str],
    user_agent: str,
    modo_pai: bool = False,
) -> dict:
    """
    Consulta a Wikidata para um lote de geoname_ids.
    Retorna dict: gnId -> melhor candidato {"item_uri", "qid", "flag_file", "origem", "parent_qid"}.
    """
    values = " ".join(f'"{gid}"' for gid in geoname_ids if gid.isdigit())
    if not values:
        return {}

    if not modo_pai:
        query = f"""
SELECT DISTINCT ?gnId ?item ?flag ?isAdmin1 ?isCountry WHERE {{
  VALUES ?gnId {{ {values} }}
  ?item wdt:P1566 ?gnId .
  OPTIONAL {{ ?item wdt:P41 ?flag . }}
  BIND(EXISTS {{ ?item wdt:P31 wd:Q10864048 }} AS ?isAdmin1)
  BIND(EXISTS {{ ?item wdt:P31 wd:Q6256 }} AS ?isCountry)
}}
"""
    else:
        # Fallback opcional: busca bandeira da entidade administrativa pai (P131),
        # evitando subir para países soberanos ou países constituintes do Reino Unido.
        query = f"""
SELECT DISTINCT ?gnId ?item ?parent ?flag ?isParentAdmin1 WHERE {{
  VALUES ?gnId {{ {values} }}
  ?item wdt:P1566 ?gnId .
  ?item wdt:P131 ?parent .
  ?parent wdt:P41 ?flag .
  FILTER (?parent NOT IN (wd:Q21, wd:Q145, wd:Q22, wd:Q25, wd:Q26))
  FILTER NOT EXISTS {{ ?parent wdt:P31 wd:Q6256 }}
  FILTER NOT EXISTS {{ ?parent wdt:P31 wd:Q3624078 }}
  FILTER NOT EXISTS {{ ?parent wdt:P31 wd:Q3336843 }}
  BIND(EXISTS {{ ?parent wdt:P31 wd:Q10864048 }} AS ?isParentAdmin1)
}}
"""

    params = urllib.parse.urlencode({"query": query, "format": "json"})
    url = f"{WIKIDATA_SPARQL_URL}?{params}"
    raw, _ = http_get_bytes(
        url,
        user_agent=user_agent,
        accept="application/sparql-results+json",
        timeout=60,
    )
    data = json.loads(raw.decode("utf-8"))
    return selecionar_melhores_bindings(data.get("results", {}).get("bindings", []), modo_pai=modo_pai)


def selecionar_melhores_bindings(bindings: list[dict], modo_pai: bool = False) -> dict:
    """Escolhe o melhor registro por geoname_id (prefere com bandeira, admin1 e não-país)."""
    candidatos: dict[str, list[tuple[tuple, dict]]] = {}

    for b in bindings:
        gn_id = b.get("gnId", {}).get("value")
        item_uri = b.get("item", {}).get("value")
        flag_uri = b.get("flag", {}).get("value")
        parent_uri = b.get("parent", {}).get("value")

        if not gn_id:
            continue

        flag_file = extrair_nome_arquivo_commons(flag_uri)
        has_flag = 1 if flag_file else 0

        if not modo_pai:
            is_admin1 = 1 if b.get("isAdmin1", {}).get("value") == "true" else 0
            is_country = 1 if b.get("isCountry", {}).get("value") == "true" else 0
            # Maior score vence: ter bandeira > não ser país > ser admin1 > ser SVG
            is_svg = 1 if (flag_file and flag_file.lower().endswith(".svg")) else 0
            score = (has_flag, 1 - is_country, is_admin1, is_svg)
            origem = "wikidata_p41" if has_flag else None
        else:
            is_parent_admin1 = 1 if b.get("isParentAdmin1", {}).get("value") == "true" else 0
            is_svg = 1 if (flag_file and flag_file.lower().endswith(".svg")) else 0
            score = (has_flag, is_parent_admin1, is_svg)
            origem = "wikidata_p131_pai" if has_flag else None

        registro = {
            "item_uri": item_uri,
            "qid": extrair_qid(item_uri),
            "parent_qid": extrair_qid(parent_uri),
            "flag_file": flag_file,
            "flag_uri": flag_uri,
            "origem": origem,
        }
        candidatos.setdefault(gn_id, []).append((score, registro))

    resultado = {}
    for gn_id, opcoes in candidatos.items():
        opcoes.sort(key=lambda x: x[0], reverse=True)
        resultado[gn_id] = opcoes[0][1]
    return resultado


def resolver_urls_commons(
    nomes_arquivos: list[str],
    user_agent: str,
    formato: str = "svg",
    largura_png: int = 320,
    tamanho_lote: int = 40,
    delay: float = 0.4,
) -> dict[str, dict]:
    """
    Resolve URLs diretas do Wikimedia Commons via MediaWiki API em lotes.
    Retorna dict: nome_arquivo_original -> {"url": ..., "mime": ..., "ext": ...}.
    """
    unicos = sorted({n for n in nomes_arquivos if n})
    resolvidos: dict[str, dict] = {}

    for idx, lote in enumerate(chunked(unicos, tamanho_lote)):
        if idx > 0 and delay > 0:
            time.sleep(delay)

        titles_map = {f"File:{nome}": nome for nome in lote}
        params = {
            "action": "query",
            "format": "json",
            "titles": "|".join(titles_map.keys()),
            "prop": "imageinfo",
            "iiprop": "url|mime|size",
            "redirects": "1",
        }
        if formato == "png":
            params["iiurlwidth"] = str(largura_png)

        url = f"{COMMONS_API_URL}?{urllib.parse.urlencode(params)}"
        try:
            raw, _ = http_get_bytes(url, user_agent=user_agent, accept="application/json", timeout=30)
            data = json.loads(raw.decode("utf-8"))
        except Exception as e:
            print(f"  [aviso] Falha ao consultar lote na API do Commons ({e}); usando fallback Special:FilePath.")
            continue

        parcial = parsear_resposta_commons(data, titles_map, formato=formato)
        resolvidos.update(parcial)

    return resolvidos


def parsear_resposta_commons(data: dict, titles_map: dict[str, str], formato: str = "svg") -> dict[str, dict]:
    """
    Mapeia a resposta do `action=query&prop=imageinfo` de volta aos nomes originais,
    tratando `normalized` e `redirects` do MediaWiki.
    """
    query = data.get("query", {})

    # Constrói cadeia de aliases: titulo_entrada -> titulo_canonico
    normalizado = {item["from"]: item["to"] for item in query.get("normalized", [])}
    redirecionado = {item["from"]: item["to"] for item in query.get("redirects", [])}

    pages = query.get("pages", {})
    info_por_titulo: dict[str, dict] = {}
    for page in pages.values():
        if "missing" in page or not page.get("imageinfo"):
            continue
        titulo = page.get("title")
        ii = page["imageinfo"][0]
        if formato == "png" and ii.get("thumburl"):
            dl_url = ii["thumburl"]
            mime = (ii.get("thumbmime") or ii.get("mime") or "").lower()
        else:
            dl_url = ii.get("url")
            mime = (ii.get("mime") or "").lower()

        if dl_url:
            ext = detectar_extensao(dl_url, mime)
            info_por_titulo[titulo] = {"url": dl_url, "mime": mime, "ext": ext}

    resultado = {}
    for titulo_entrada, nome_original in titles_map.items():
        atual = titulo_entrada
        visitados = set()
        while atual not in visitados:
            visitados.add(atual)
            if atual in normalizado:
                atual = normalizado[atual]
            elif atual in redirecionado:
                atual = redirecionado[atual]
            else:
                break

        if atual in info_por_titulo:
            resultado[nome_original] = info_por_titulo[atual]

    return resultado


def detectar_extensao(url: str, content_type: str = "") -> str:
    """Determina a extensão real do arquivo a partir do Content-Type ou da URL."""
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct in MIME_PARA_EXT:
        return MIME_PARA_EXT[ct]

    caminho = urllib.parse.urlparse(url).path
    sufixo = Path(caminho).suffix.lower()
    if sufixo == ".jpeg":
        return ".jpg"
    if sufixo in EXTS_VALIDAS:
        return sufixo

    chute = mimetypes.guess_extension(ct) if ct else None
    if chute == ".jpeg":
        return ".jpg"
    if chute in EXTS_VALIDAS:
        return chute

    return ".bin"


def arquivo_existente_para_id(pasta: Path, reg_id: str, formato: str) -> Path | None:
    """Procura se já existe um arquivo baixado para o ID (para retomada automática)."""
    preferencia = [".png", ".svg", ".jpg", ".webp", ".gif"] if formato == "png" else [".svg", ".png", ".jpg", ".webp", ".gif"]
    for ext in preferencia:
        candidato = pasta / f"{reg_id}{ext}"
        if candidato.exists() and candidato.stat().st_size > 0:
            return candidato
    return None


def validar_conteudo_imagem(conteudo: bytes, ext: str) -> bool:
    """Valida minimamente se o corpo baixado é realmente uma imagem e não uma página HTML de erro."""
    if not conteudo or len(conteudo) < 20:
        return False
    inicio = conteudo[:256].lstrip()
    if ext == ".svg":
        return b"<svg" in conteudo[:4096].lower() or b"<?xml" in inicio.lower()
    if ext == ".png":
        return conteudo.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == ".jpg":
        return conteudo.startswith(b"\xff\xd8\xff")
    if ext == ".gif":
        return conteudo.startswith((b"GIF87a", b"GIF89a"))
    if ext == ".webp":
        return conteudo.startswith(b"RIFF") and conteudo[8:12] == b"WEBP"
    return not inicio.lower().startswith((b"<!doctype html", b"<html"))


def carregar_regioes(caminho: Path, paises: set[str] | None, limite: int | None) -> list[dict]:
    if not caminho.exists():
        raise FileNotFoundError(
            f"Arquivo '{caminho}' não encontrado. Rode antes o 'gerar_cidades_mundo-v2.py'."
        )
    with open(caminho, encoding="utf-8") as f:
        dados = json.load(f)

    if paises:
        paises_upper = {p.upper() for p in paises}
        dados = [r for r in dados if str(r.get("pais", "")).upper() in paises_upper]

    if limite is not None and limite > 0:
        dados = dados[:limite]

    return dados


def montar_links_busca(nome: str, pais: str) -> dict:
    termo_commons = urllib.parse.quote_plus(f"Flag of {nome}")
    termo_wd = urllib.parse.quote_plus(nome)
    return {
        "commons": f"https://commons.wikimedia.org/w/index.php?search={termo_commons}",
        "wikidata": f"https://www.wikidata.org/wiki/Special:Search?search={termo_wd}",
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Baixa bandeiras regionais via Wikidata + Wikimedia Commons a partir de regioes_para_bandeiras.json."
    )
    parser.add_argument(
        "--input",
        default="regioes_para_bandeiras.json",
        help="Caminho para regioes_para_bandeiras.json (padrão: regioes_para_bandeiras.json).",
    )
    parser.add_argument(
        "--output",
        default="flags/regions",
        help="Pasta de saída das bandeiras (padrão: flags/regions).",
    )
    parser.add_argument(
        "--formato",
        choices=["svg", "png"],
        default="svg",
        help="Formato preferencial: svg (original vetorial) ou png (miniatura redimensionada).",
    )
    parser.add_argument(
        "--largura",
        type=int,
        default=320,
        help="Largura em pixels quando --formato png (padrão: 320).",
    )
    parser.add_argument(
        "--pais",
        nargs="+",
        help="Filtrar por código(s) de 3 letras, ex.: --pais BRA ESP ENG.",
    )
    parser.add_argument(
        "--limite",
        type=int,
        help="Limita a quantidade de regiões processadas (útil para teste rápido).",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=0.6,
        help="Pausa em segundos entre downloads individuais (padrão: 0.6).",
    )
    parser.add_argument(
        "--lote-sparql",
        type=int,
        default=50,
        help="Quantidade de geoname_ids por consulta SPARQL (padrão: 50).",
    )
    parser.add_argument(
        "--agrupar-por-pais",
        action="store_true",
        help="Salva em subpastas por país (ex.: flags/regions/BRA/BRA_rio-grande-do-sul.svg).",
    )
    parser.add_argument(
        "--fallback-pai",
        action="store_true",
        help="Se a região não tiver bandeira P41 direta, tenta herdar da entidade pai P131 (exclui países).",
    )
    parser.add_argument(
        "--forcar",
        action="store_true",
        help="Rebaixa e sobrescreve arquivos que já existem localmente.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Apenas resolve as URLs e gera o relatório, sem baixar as imagens.",
    )
    parser.add_argument(
        "--user-agent",
        default=DEFAULT_USER_AGENT,
        help="Header User-Agent enviado à Wikidata/Wikimedia.",
    )
    parser.add_argument(
        "--relatorio",
        default="relatorio_bandeiras.json",
        help="Arquivo JSON de relatório final (padrão: relatorio_bandeiras.json).",
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    output_dir = Path(args.output)
    relatorio_path = Path(args.relatorio)

    try:
        regioes = carregar_regioes(input_path, set(args.pais) if args.pais else None, args.limite)
    except FileNotFoundError as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    if not regioes:
        print("Nenhuma região encontrada com os filtros informados.")
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    print(f"Regiões selecionadas: {len(regioes)} | Formato: {args.formato} | Saída: {output_dir}")

    relatorio = {
        "total_selecionadas": len(regioes),
        "formato": args.formato,
        "baixadas": [],
        "ja_existentes": [],
        "nao_encontradas": [],
        "erros": [],
    }

    pendentes: list[dict] = []
    for reg in regioes:
        pasta_destino = output_dir / reg["pais"] if args.agrupar_por_pais else output_dir
        if not args.forcar:
            existente = arquivo_existente_para_id(pasta_destino, reg["id"], args.formato)
            if existente:
                relatorio["ja_existentes"].append({"id": reg["id"], "arquivo": str(existente)})
                continue
        pendentes.append(reg)

    if relatorio["ja_existentes"]:
        print(f"Pulando {len(relatorio['ja_existentes'])} bandeira(s) já existente(s). (Use --forcar para rebaixar.)")

    if not pendentes:
        print("Nada novo para baixar.")
        with open(relatorio_path, "w", encoding="utf-8") as f:
            json.dump(relatorio, f, ensure_ascii=False, indent=2)
        return 0

    # Separa registros com geoname_id válido
    gn_ids_pendentes = sorted({str(r["geoname_id"]).strip() for r in pendentes if r.get("geoname_id")})
    mapa_wikidata: dict[str, dict] = {}

    print(f"\n[1/3] Consultando Wikidata (SPARQL) para {len(gn_ids_pendentes)} geoname_id(s)...")
    for idx, lote in enumerate(chunked(gn_ids_pendentes, args.lote_sparql)):
        if idx > 0:
            time.sleep(0.5)
        try:
            encontrados = consultar_sparql_lote(lote, user_agent=args.user_agent, modo_pai=False)
            mapa_wikidata.update(encontrados)
            print(f"  Lote {idx + 1}: {sum(1 for v in encontrados.values() if v.get('flag_file'))}/{len(lote)} com bandeira P41.")
        except Exception as e:
            print(f"  [erro] Falha no lote SPARQL {idx + 1}: {e}")
            for gid in lote:
                relatorio["erros"].append({"etapa": "sparql_p41", "geoname_id": gid, "erro": str(e)})

    # Passo opcional: fallback via P131 (entidade pai) apenas para quem não trouxe flag_file
    if args.fallback_pai:
        sem_bandeira = [
            gid for gid in gn_ids_pendentes
            if not mapa_wikidata.get(gid, {}).get("flag_file")
        ]
        if sem_bandeira:
            print(f"\n  Tentando fallback via entidade pai (P131) para {len(sem_bandeira)} região(ões)...")
            for idx, lote in enumerate(chunked(sem_bandeira, args.lote_sparql)):
                if idx > 0:
                    time.sleep(0.5)
                try:
                    encontrados_pai = consultar_sparql_lote(lote, user_agent=args.user_agent, modo_pai=True)
                    recuperadas = 0
                    for gid, info_pai in encontrados_pai.items():
                        if info_pai.get("flag_file"):
                            mapa_wikidata[gid] = info_pai
                            recuperadas += 1
                    print(f"  Fallback pai lote {idx + 1}: {recuperadas}/{len(lote)} recuperadas.")
                except Exception as e:
                    print(f"  [erro] Falha no fallback SPARQL pai lote {idx + 1}: {e}")

    # Passo 2: resolve URLs diretas via API do Wikimedia Commons
    arquivos_commons = [
        info["flag_file"]
        for info in mapa_wikidata.values()
        if info.get("flag_file")
    ]
    print(f"\n[2/3] Resolvendo {len(set(arquivos_commons))} arquivo(s) na API do Wikimedia Commons...")
    mapa_commons = resolver_urls_commons(
        arquivos_commons,
        user_agent=args.user_agent,
        formato=args.formato,
        largura_png=args.largura,
    )
    print(f"  URLs diretas obtidas: {len(mapa_commons)}/{len(set(arquivos_commons))}")

    # Passo 3: downloads individuais
    print(f"\n[3/3] {'Simulando' if args.dry_run else 'Baixando'} bandeiras...")
    for idx, reg in enumerate(pendentes, start=1):
        reg_id = reg["id"]
        pais = reg["pais"]
        nome = reg["nome"]
        gn_id = str(reg["geoname_id"]).strip() if reg.get("geoname_id") else ""

        if not gn_id:
            relatorio["nao_encontradas"].append({
                "id": reg_id,
                "pais": pais,
                "nome": nome,
                "geoname_id": None,
                "motivo": "sem_geoname_id",
                "links_busca": montar_links_busca(nome, pais),
            })
            continue

        wd_info = mapa_wikidata.get(gn_id)
        if not wd_info or not wd_info.get("flag_file"):
            motivo = "item_sem_bandeira_p41" if (wd_info and wd_info.get("qid")) else "geoname_id_nao_encontrado_no_wikidata"
            relatorio["nao_encontradas"].append({
                "id": reg_id,
                "pais": pais,
                "nome": nome,
                "geoname_id": gn_id,
                "wikidata_item": f"https://www.wikidata.org/wiki/{wd_info['qid']}" if (wd_info and wd_info.get("qid")) else None,
                "motivo": motivo,
                "links_busca": montar_links_busca(nome, pais),
            })
            print(f"  [{idx}/{len(pendentes)}] SEM BANDEIRA: {reg_id} ({motivo})")
            continue

        flag_file = wd_info["flag_file"]
        commons_info = mapa_commons.get(flag_file)
        if commons_info:
            dl_url = commons_info["url"]
            ext_prevista = commons_info["ext"]
        else:
            largura_fb = args.largura if args.formato == "png" else None
            dl_url = flag_titulo_para_url_fallback(flag_file, largura_png=largura_fb)
            ext_prevista = ".png" if args.formato == "png" else detectar_extensao(dl_url)

        if args.dry_run:
            relatorio["baixadas"].append({
                "id": reg_id,
                "arquivo": None,
                "url": dl_url,
                "origem": wd_info.get("origem"),
                "dry_run": True,
            })
            print(f"  [{idx}/{len(pendentes)}] [DRY-RUN] {reg_id} -> {dl_url}")
            continue

        if args.delay > 0 and idx > 1:
            time.sleep(args.delay)

        try:
            conteudo, content_type = http_get_bytes(dl_url, user_agent=args.user_agent, timeout=30)
            ext_final = detectar_extensao(dl_url, content_type)
            if ext_final == ".bin":
                ext_final = ext_prevista if ext_prevista != ".bin" else (".png" if args.formato == "png" else ".svg")

            if not validar_conteudo_imagem(conteudo, ext_final):
                raise ValueError(f"Conteúdo baixado não parece ser uma imagem válida ({content_type or 'sem content-type'}).")

            pasta_destino = output_dir / pais if args.agrupar_por_pais else output_dir
            pasta_destino.mkdir(parents=True, exist_ok=True)
            destino = pasta_destino / f"{reg_id}{ext_final}"
            destino.write_bytes(conteudo)

            relatorio["baixadas"].append({
                "id": reg_id,
                "arquivo": str(destino),
                "url": dl_url,
                "origem": wd_info.get("origem"),
                "wikidata_item": f"https://www.wikidata.org/wiki/{wd_info['qid']}" if wd_info.get("qid") else None,
                "parent_item": f"https://www.wikidata.org/wiki/{wd_info['parent_qid']}" if wd_info.get("parent_qid") else None,
                "bytes": len(conteudo),
            })
            print(f"  [{idx}/{len(pendentes)}] OK: {destino} ({len(conteudo)} bytes)")
        except Exception as e:
            relatorio["erros"].append({
                "etapa": "download",
                "id": reg_id,
                "url": dl_url,
                "erro": str(e),
            })
            print(f"  [{idx}/{len(pendentes)}] ERRO: {reg_id} -> {e}")

    with open(relatorio_path, "w", encoding="utf-8") as f:
        json.dump(relatorio, f, ensure_ascii=False, indent=2)

    print("\nResumo final:")
    print(f"  Baixadas:        {len(relatorio['baixadas'])}")
    print(f"  Já existentes:   {len(relatorio['ja_existentes'])}")
    print(f"  Não encontradas: {len(relatorio['nao_encontradas'])}")
    print(f"  Erros:           {len(relatorio['erros'])}")
    print(f"  Relatório salvo: {relatorio_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
