import csv
import json
import os
import re
import unicodedata
from collections import defaultdict

# ==============================================================================
# MAPEAMENTO ISO-2 (GeoNames) -> SIGLA DE 3 LETRAS (código de 3 letras)
# ==============================================================================

# Reino Unido (GB) separado pela coluna admin1 (row[10]) do GeoNames
GB_PARA_CODIGO = {
    "ENG": "ENG",  # Inglaterra
    "SCT": "SCO",  # Escócia
    "WLS": "WAL",  # País de Gales
    "NIR": "NIR",  # Irlanda do Norte
}

ISO2_PARA_CODIGO = {
    # --- EU (Europa - 51 + 4 do Reino Unido = 55) ---
    "AL": "ALB", "DE": "GER", "AD": "AND", "AM": "ARM", "AT": "AUT",
    "AZ": "AZE", "BE": "BEL", "BY": "BLR", "BA": "BIH", "BG": "BUL",
    "KZ": "KAZ", "CY": "CYP", "HR": "CRO", "DK": "DEN", "SK": "SVK",
    "SI": "SVN", "ES": "ESP", "EE": "EST", "FI": "FIN", "FR": "FRA",
    "GE": "GEO", "GI": "GIB", "GR": "GRE", "HU": "HUN", "FO": "FRO",
    "IE": "IRL", "IS": "ISL", "IL": "ISR", "IT": "ITA", "XK": "KOS",
    "LV": "LVA", "LI": "LIE", "LT": "LTU", "LU": "LUX", "MK": "MKD",
    "MT": "MLT", "MD": "MDA", "ME": "MNE", "NO": "NOR", "NL": "NED",
    "PL": "POL", "PT": "POR", "RO": "ROU", "RU": "RUS", "SM": "SMR",
    "RS": "SRB", "SE": "SWE", "CH": "SUI", "CZ": "CZE", "TR": "TUR",
    "UA": "UKR",

    # --- SA (América do Sul - 10) ---
    "AR": "ARG", "BO": "BOL", "BR": "BRA", "CL": "CHI", "CO": "COL",
    "EC": "ECU", "PY": "PAR", "PE": "PER", "UY": "URU", "VE": "VEN",

    # --- NA (América do Norte, Central e Caribe - 41) ---
    "AI": "AIA", "AG": "ATG", "AW": "ARU", "BS": "BAH", "BB": "BRB",
    "BZ": "BLZ", "BM": "BER", "BQ": "BOE", "CA": "CAN", "CR": "CRC",
    "CU": "CUB", "CW": "CUW", "DM": "DMA", "SV": "SLV", "US": "USA",
    "GD": "GRN", "GP": "GLP", "GT": "GUA", "GY": "GUY", "GF": "GUF",
    "HT": "HAI", "HN": "HON", "KY": "CAY", "TC": "TCA", "VI": "VIR",
    "VG": "VGB", "JM": "JAM", "MQ": "MTQ", "MX": "MEX", "MS": "MSR",
    "NI": "NCA", "PA": "PAN", "PR": "PUR", "DO": "DOM", "MF": "SMN",
    "LC": "LCA", "KN": "SKN", "VC": "VIN", "SX": "SXM", "SR": "SUR",
    "TT": "TRI",

    # --- AS (Ásia - 47) ---
    "AF": "AFG", "SA": "KSA", "AU": "AUS", "BH": "BHR", "BD": "BAN",
    "BN": "BRU", "BT": "BHU", "KH": "CAM", "QA": "QAT", "CN": "CHN",
    "KP": "PRK", "KR": "KOR", "AE": "UAE", "PH": "PHI", "GU": "GUM",
    "HK": "HKG", "YE": "YEM", "MP": "NMI", "IN": "IND", "ID": "IDN",
    "IR": "IRN", "IQ": "IRQ", "JP": "JPN", "JO": "JOR", "KW": "KUW",
    "LA": "LAO", "LB": "LBN", "MO": "MAC", "MY": "MAS", "MV": "MDV",
    "MM": "MYA", "MN": "MNG", "NP": "NEP", "OM": "OMA", "PS": "PLE",
    "PK": "PAK", "KG": "KGZ", "SG": "SIN", "SY": "SYR", "LK": "SRI",
    "TH": "THA", "TW": "TPE", "TJ": "TJK", "TL": "TLS", "TM": "TKM",
    "UZ": "UZB", "VN": "VIE",

    # --- AF (África - 54) ---
    "ZA": "RSA", "AO": "ANG", "DZ": "ALG", "BJ": "BEN", "BW": "BOT",
    "BF": "BFA", "BI": "BDI", "CV": "CPV", "CM": "CMR", "TD": "CHA",
    "KM": "COM", "CG": "CGO", "CI": "CIV", "DJ": "DJI", "EG": "EGY",
    "ER": "ERI", "SZ": "SWZ", "ET": "ETH", "GA": "GAB", "GM": "GAM",
    "GH": "GHA", "GN": "GUI", "GW": "GNB", "GQ": "EQG", "LS": "LES",
    "LR": "LBR", "LY": "LBY", "MG": "MAD", "MW": "MWI", "ML": "MLI",
    "MA": "MAR", "MU": "MRI", "MR": "MTN", "MZ": "MOZ", "NA": "NAM",
    "NE": "NIG", "NG": "NGA", "KE": "KEN", "CF": "CTA", "CD": "COD",
    "RW": "RWA", "ST": "STP", "SN": "SEN", "SL": "SLE", "SC": "SEY",
    "SO": "SOM", "SD": "SDN", "SS": "SSD", "TZ": "TAN", "TG": "TOG",
    "TN": "TUN", "UG": "UGA", "ZM": "ZAM", "ZW": "ZIM",

    # --- OC (Oceania - 11) ---
    "FJ": "FIJ", "CK": "COK", "SB": "SOL", "NC": "NCL", "NZ": "NZL",
    "PG": "PNG", "WS": "SAM", "AS": "ASA", "PF": "TAH", "TO": "TGA",
    "VU": "VAN",
}

# ==============================================================================
# PAÍSES COM BANDEIRA REGIONAL HABILITADA (20 países)
# ==============================================================================
# Grupo 1 (15): BRA, USA, CAN, ARG, GER, ESP, SUI, AUT, ITA, NED, POL, UKR, RUS, JPN, AUS
# Extras  (5) : COL, CHI, VEN, BEL (3 regiões via admin1), ENG (condados/distritos via admin2)

PAISES_COM_REGIAO_ADMIN1 = {
    "BRA", "USA", "CAN", "ARG",
    "GER", "ESP", "SUI", "AUT", "ITA", "NED", "POL", "UKR", "RUS",
    "JPN", "AUS",
    "COL", "CHI", "VEN",
    "BEL",  # No GeoNames, admin1 de BE corresponde exatamente às 3 regiões (BRU, VLG, WAL)
}

PAISES_COM_REGIAO_ADMIN2 = {
    "ENG",  # No GeoNames, admin1 de GB é ENG/SCT/WLS/NIR; as subdivisões da Inglaterra ficam em admin2
}

# ==============================================================================
# TOTAL DE TIMES NAS DIVISÕES NACIONAIS POR ASSOCIAÇÃO (218 associações)
# ==============================================================================

COTAS_MUNDO = {
    # EU (55)
    "ALB": 46, "GER": 56, "AND": 20, "ARM": 24, "AUT": 28, "AZE": 34,
    "BEL": 60, "BLR": 34, "BIH": 12, "BUL": 36, "KAZ": 54, "CYP": 62,
    "CRO": 38, "DEN": 48, "SCO": 42, "SVK": 26, "SVN": 26, "ESP": 172,
    "EST": 30, "FIN": 34, "FRA": 102, "GEO": 52, "GIB": 11, "GRE": 34,
    "HUN": 28, "FRO": 42, "ENG": 116, "IRL": 20, "NIR": 38, "ISL": 58,
    "ISR": 30, "ITA": 100, "KOS": 30, "LVA": 24, "LIE": 0,  "LTU": 26,
    "LUX": 32, "MKD": 28, "MLT": 48, "MDA": 20, "MNE": 20, "NOR": 60,
    "WAL": 12, "NED": 56, "POL": 54, "POR": 112, "ROU": 38, "RUS": 54,
    "SMR": 16, "SRB": 32, "SWE": 64, "SUI": 40, "CZE": 32, "TUR": 139,
    "UKR": 54,

    # SA (10)
    "ARG": 66, "BOL": 16, "BRA": 124, "CHI": 46, "COL": 36,
    "ECU": 28, "PAR": 28, "PER": 34,  "URU": 56, "VEN": 30,

    # NA (41)
    "AIA": 10, "ATG": 42, "ARU": 30, "BAH": 10, "BRB": 34, "BLZ": 8,
    "BER": 20, "BOE": 10, "CAN": 8,  "CRC": 30, "CUB": 16, "CUW": 30,
    "DMA": 20, "SLV": 72, "USA": 68, "GRN": 30, "GLP": 28, "GUA": 72,
    "GUY": 10, "GUF": 26, "HAI": 42, "HON": 42, "CAY": 20, "TCA": 7,
    "VIR": 8,  "VGB": 11, "JAM": 28, "MTQ": 28, "MEX": 69, "MSR": 8,
    "NCA": 30, "PAN": 36, "PUR": 10, "DOM": 22, "SMN": 10, "LCA": 20,
    "SKN": 24, "VIN": 24, "SXM": 10, "SUR": 22, "TRI": 26,

    # AS (47)
    "AFG": 12, "KSA": 68, "AUS": 13, "BHR": 24, "BAN": 22, "BRU": 14,
    "BHU": 10, "CAM": 23, "QAT": 20, "CHN": 52, "PRK": 24, "KOR": 58,
    "UAE": 46, "PHI": 10, "GUM": 10, "HKG": 58, "YEM": 34, "NMI": 8,
    "IND": 35, "IDN": 62, "IRN": 62, "IRQ": 44, "JPN": 76, "JOR": 28,
    "KUW": 16, "LAO": 8,  "LBN": 24, "MAC": 32, "MAS": 29, "MDV": 18,
    "MYA": 22, "MNG": 20, "NEP": 42, "OMA": 26, "PLE": 12, "PAK": 12,
    "KGZ": 10, "SIN": 17, "SYR": 36, "SRI": 10, "THA": 34, "TPE": 16,
    "TJK": 24, "TLS": 20, "TKM": 9,  "UZB": 24, "VIE": 26,

    # AF (54)
    "RSA": 32, "ANG": 16, "ALG": 48, "BEN": 32, "BOT": 16, "BFA": 32,
    "BDI": 32, "CPV": 12, "CMR": 32, "CHA": 12, "COM": 12, "CGO": 14,
    "CIV": 44, "DJI": 20, "EGY": 38, "ERI": 10, "SWZ": 28, "ETH": 42,
    "GAB": 26, "GAM": 34, "GHA": 18, "GUI": 28, "GNB": 36, "EQG": 12,
    "LES": 16, "LBR": 30, "LBY": 20, "MAD": 16, "MWI": 16, "MLI": 14,
    "MAR": 48, "MRI": 20, "MTN": 32, "MOZ": 12, "NAM": 16, "NIG": 16,
    "NGA": 56, "KEN": 38, "CTA": 12, "COD": 20, "RWA": 40, "STP": 12,
    "SEN": 56, "SLE": 18, "SEY": 20, "SOM": 24, "SDN": 18, "SSD": 14,
    "TAN": 32, "TOG": 30, "TUN": 44, "UGA": 32, "ZAM": 36, "ZIM": 18,

    # OC (11)
    "FIJ": 20, "COK": 6,  "SOL": 12, "NCL": 10, "NZL": 10, "PNG": 8,
    "SAM": 12, "ASA": 11, "TAH": 20, "TGA": 8,  "VAN": 8,
}


def slugify(texto: str) -> str:
    """Converte um nome em slug ASCII seguro para nome de arquivo/ID."""
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    norm = re.sub(r"[^a-zA-Z0-9]+", "-", norm).strip("-").lower()
    return norm or "unknown"


def carregar_tabela_admin(caminho: str) -> dict:
    """
    Lê admin1CodesASCII.txt ou admin2Codes.txt do GeoNames.
    Formato de cada linha (TAB): code, name, asciiname, geonameid
    """
    tabela = {}
    if not os.path.exists(caminho):
        return tabela

    with open(caminho, encoding="utf-8") as f:
        reader = csv.reader(f, delimiter="\t")
        for row in reader:
            if len(row) >= 4:
                tabela[row[0]] = {
                    "nome": row[1],
                    "nome_ascii": row[2],
                    "geoname_id": row[3],
                }
    return tabela


def montar_info_regiao(
    codigo_pais: str,
    iso2: str,
    admin1: str,
    admin2: str,
    admin1_map: dict,
    admin2_map: dict,
) -> dict | None:
    """Retorna os metadados da região/estado para os 20 países habilitados."""
    if codigo_pais in PAISES_COM_REGIAO_ADMIN1 and admin1:
        chave = f"{iso2}.{admin1}"
        info = admin1_map.get(chave)
        nome = info["nome"] if info else admin1
        nome_ascii = info["nome_ascii"] if info else admin1
        geoname_id = info["geoname_id"] if info else None

        return {
            "id": f"{codigo_pais}_{slugify(nome_ascii)}",
            "nome": nome,
            "codigo_admin": admin1,
            "codigo_geonames": chave,
            "geoname_id": geoname_id,
        }

    if codigo_pais in PAISES_COM_REGIAO_ADMIN2 and admin1 and admin2:
        chave = f"{iso2}.{admin1}.{admin2}"
        info = admin2_map.get(chave)
        nome = info["nome"] if info else admin2
        nome_ascii = info["nome_ascii"] if info else admin2
        geoname_id = info["geoname_id"] if info else None

        return {
            "id": f"{codigo_pais}_{slugify(nome_ascii)}",
            "nome": nome,
            "codigo_admin": admin2,
            "codigo_geonames": chave,
            "geoname_id": geoname_id,
        }

    return None


def gerar_cidades_mundo(
    arquivo_cidades: str = "cities500.txt",
    arquivo_admin1: str = "admin1CodesASCII.txt",
    arquivo_admin2: str = "admin2Codes.txt",
    arquivo_saida: str = "cidades_mundo.json",
    arquivo_regioes: str = "regioes_para_bandeiras.json",
) -> None:
    if not os.path.exists(arquivo_cidades):
        raise FileNotFoundError(
            f"Arquivo '{arquivo_cidades}' não encontrado. "
            "Baixe em: https://download.geonames.org/export/dump/cities500.zip"
        )

    admin1_map = carregar_tabela_admin(arquivo_admin1)
    admin2_map = carregar_tabela_admin(arquivo_admin2)

    if not admin1_map:
        print(
            f"AVISO: '{arquivo_admin1}' não encontrado. Os nomes/IDs das regiões não serão resolvidos.\n"
            "Baixe em: https://download.geonames.org/export/dump/admin1CodesASCII.txt"
        )
    if not admin2_map:
        print(
            f"AVISO: '{arquivo_admin2}' não encontrado. Os condados/distritos da Inglaterra (ENG) não serão resolvidos.\n"
            "Baixe em: https://download.geonames.org/export/dump/admin2Codes.txt"
        )

    cidades_por_pais = defaultdict(list)

    with open(arquivo_cidades, encoding="utf-8") as f:
        reader = csv.reader(f, delimiter="\t")
        for row in reader:
            iso2 = row[8]
            admin1 = row[10]
            admin2 = row[11]

            if iso2 == "GB":
                codigo_pais = GB_PARA_CODIGO.get(admin1)
            else:
                codigo_pais = ISO2_PARA_CODIGO.get(iso2)

            if not codigo_pais or COTAS_MUNDO.get(codigo_pais, 0) <= 0:
                continue

            regiao = montar_info_regiao(
                codigo_pais, iso2, admin1, admin2, admin1_map, admin2_map
            )

            cidades_por_pais[codigo_pais].append({
                "nome": row[1],
                "populacao": int(row[14]),
                "lat": float(row[4]),
                "lon": float(row[5]),
                "regiao": regiao,
            })

    resultado = {}
    regioes_unicas = {}
    incompletos = []

    for codigo_pais, limite in COTAS_MUNDO.items():
        if limite == 0:
            resultado[codigo_pais] = []
            continue

        ordenadas = sorted(
            cidades_por_pais[codigo_pais],
            key=lambda x: x["populacao"],
            reverse=True,
        )
        selecionadas = ordenadas[:limite]
        resultado[codigo_pais] = selecionadas

        for cidade in selecionadas:
            reg = cidade["regiao"]
            if reg and reg["id"] not in regioes_unicas:
                regioes_unicas[reg["id"]] = {
                    "id": reg["id"],
                    "pais": codigo_pais,
                    "nome": reg["nome"],
                    "codigo_admin": reg["codigo_admin"],
                    "codigo_geonames": reg["codigo_geonames"],
                    "geoname_id": reg["geoname_id"],
                }

        if len(selecionadas) < limite:
            incompletos.append((codigo_pais, len(selecionadas), limite))

    with open(arquivo_saida, "w", encoding="utf-8") as out:
        json.dump(resultado, out, ensure_ascii=False, indent=2)

    lista_regioes = sorted(regioes_unicas.values(), key=lambda x: (x["pais"], x["nome"]))
    with open(arquivo_regioes, "w", encoding="utf-8") as out:
        json.dump(lista_regioes, out, ensure_ascii=False, indent=2)

    total_cidades = sum(len(v) for v in resultado.values())
    print(f"Arquivo '{arquivo_saida}' gerado com sucesso!")
    print(f"Arquivo '{arquivo_regioes}' gerado com {len(lista_regioes)} regiões únicas para download de bandeiras.")
    print(f"Total de associações: {len(resultado)} | Total de cidades extraídas: {total_cidades}")

    if incompletos:
        print(f"\nAviso: {len(incompletos)} países/territórios tiveram menos cidades no GeoNames do que a cota:")
        for codigo, encontradas, cota in incompletos:
            print(f"  - {codigo}: {encontradas}/{cota}")


if __name__ == "__main__":
    gerar_cidades_mundo()
