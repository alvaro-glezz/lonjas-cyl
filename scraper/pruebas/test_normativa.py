"""Normativa agraria (scraper/normativa.py): filtro del BOCYL y del BOE."""
from datetime import date

from conftest import _cargar

n = _cargar("normativa")
CSV = ("Nº Edición#Fecha Publicación#Sección#Subsección#Apartado#Organismo#Suborganismo#Rango#Nº Oficial#Fecha Disposición#Título#"
       "Página inicial#Página final#Enlace fichero pdf#Enlace fichero xml#Enlace fichero html\n"
       "230/2026#27/11/2026#I. COMUNIDAD DE CASTILLA Y LEÓN#C. OTRAS DISPOSICIONES##CONSEJERÍA DE AGRICULTURA, GANADERÍA Y DESARROLLO RURAL##ORDEN#"
       "AGR/1/2026#20/11/2026#ORDEN AGR/1/2026, por la que se convocan ayudas a la incorporación de jóvenes agricultores.#1#2#http://x/a.pdf##http://x/a.html\n"
       "230/2026#27/11/2026#I. COMUNIDAD DE CASTILLA Y LEÓN#B. AUTORIDADES Y PERSONAL##CONSEJERÍA DE AGRICULTURA, GANADERÍA Y DESARROLLO RURAL##ORDEN#"
       "AGR/2/2026#20/11/2026#ORDEN por la que se nombra jefe de servicio.#1#2#http://x/b.pdf##http://x/b.html\n"
       "230/2026#27/11/2026#I. COMUNIDAD DE CASTILLA Y LEÓN#C. OTRAS DISPOSICIONES##CONSEJERÍA DE SANIDAD##ORDEN#SAN/3/2026#20/11/2026#"
       "ORDEN sobre vacunas.#1#2#http://x/c.pdf##http://x/c.html\n"
       "200/2026#01/08/2026#I. COMUNIDAD DE CASTILLA Y LEÓN#C. OTRAS DISPOSICIONES##CONSEJERÍA DE AGRICULTURA, GANADERÍA Y DESARROLLO RURAL##ORDEN#"
       "AGR/4/2026#20/07/2026#ORDEN antigua de lengua azul.#1#2#http://x/d.pdf##http://x/d.html\n")


def test_bocyl():
    filas = n.leer_bocyl(CSV, date(2026, 9, 1))
    assert [f["titulo"][:24] for f in filas] == ["ORDEN AGR/1/2026, por la"]
    assert filas[0]["tema"] == "Ayudas y PAC" and filas[0]["url"] == "https://x/a.html" and filas[0]["fecha"] == "2026-11-27"


def test_temas():
    assert n.tema("Resolución del Plan de Seguros Agrarios Combinados") == "Seguros agrarios"
    assert n.tema("Medidas frente a la lengua azul en ovino") == "Ganadería y sanidad animal"
    assert n.tema("Convocatoria de oposiciones de ingenieros agrónomos") is None
    assert n.tema("Concurso de pintura") is None


def test_boe():
    j = {"data": {"sumario": {"diario": [{"seccion": [
        {"nombre": "I. Disposiciones generales", "departamento": [
            {"nombre": "MINISTERIO DE AGRICULTURA, PESCA Y ALIMENTACIÓN", "epigrafe": [{"item": [
                {"identificador": "BOE-A-2026-1", "titulo": "Real Decreto sobre la aplicación de la PAC", "url_html": "https://boe/1"},
                {"identificador": "BOE-A-2026-2", "titulo": "Orden sobre buques de pesca de altura", "url_html": "https://boe/2"}]}]},
            {"nombre": "MINISTERIO DE HACIENDA", "item": {"identificador": "BOE-A-2026-3", "titulo": "Orden de módulos del IRPF", "url_html": "https://boe/3"}}]},
        {"nombre": "II. Autoridades y personal", "departamento": {"nombre": "MINISTERIO DE AGRICULTURA, PESCA Y ALIMENTACIÓN",
                                                                 "item": {"identificador": "BOE-A-2026-4", "titulo": "Ceses", "url_html": "x"}}}]}]}}}
    filas = n.leer_boe(j, date(2026, 11, 28))
    assert [f["url"] for f in filas] == ["https://boe/1"] and filas[0]["tema"] == "Ayudas y PAC"


def test_filtro_quita_ruido():
    import normativa as n
    ruido = [
        "RESOLUCIÓN de 3 de noviembre, por la que se hace pública la declaración de impacto ambiental de una explotación porcina",
        "ANUNCIO relativo a la ocupación temporal de la vía pecuaria «Cañada Real»",
        "Resolución por la que se publica el Convenio con la Comunidad Foral de Navarra en materia de sanidad animal",
        "ANUNCIO por el que se da publicidad a la relación de personas beneficiarias de las ayudas agroambientales",
        "ORDEN MAE/1170/2026, por la que se declaran de utilidad pública y se incluyen en el monte «X» unas parcelas",
    ]
    for t in ruido:
        assert n.tema(t) is None, t
    buenos = [
        "Real Decreto 1059/2026, por el que se modifica el Real Decreto 1047/2022 de ayudas de la PAC",
        "Orden APA/1265/2026, por la que se definen los bienes y los rendimientos asegurables del seguro de cultivos herbáceos",
    ]
    for t in buenos:
        assert n.tema(t), t


def test_sigue_valido_descarta_otros_que_no_son_de_agricultura():
    import normativa as n
    it = {"titulo": "RESOLUCIÓN de la Dirección General de Tributos sobre la tasa de explotaciones agrarias",
          "organismo": "Consejería de Economía y Hacienda", "rango": "RESOLUCIÓN"}
    assert n.sigue_valido(it) is (n.tema(it["titulo"]) not in (None, "Otros asuntos agrarios"))
