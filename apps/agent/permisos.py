"""Agente de permisos: confirma o corrige cada permiso del catálogo con el texto de data/normativa/.

Uso: python3 apps/agent/permisos.py           escribe apps/agent/permisos.json
     python3 apps/agent/permisos.py --prueba  corre las comprobaciones sin llamar al LLM
"""
import json
import os
import re
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
NORMATIVA = RAIZ / "data" / "normativa"
CATALOGO = RAIZ / "apps" / "model" / "tipologias.json"
SALIDA = Path(__file__).with_name("permisos.json")
VENTANA = 3000

SISTEMA = """Eres abogado urbanista en Chile. Verificas si un permiso que exige un catálogo está bien fundado en los textos legales que se te entregan, y solo en ellos.
Responde solo con un objeto JSON, sin markdown:
{"estado": "verificado" | "corregido" | "sin_fuente",
 "norma": "cita de la norma, corregida si hace falta (ley o decreto y artículo)",
 "cuando": "cuándo se exige, en una o dos frases, corregido si hace falta",
 "cita": "frase copiada letra por letra de uno de los textos, que respalda lo anterior",
 "fuente": "archivo y artículo de donde sale la cita"}
"verificado": el texto respalda la norma y el cuándo tal como vienen. "corregido": el texto respalda el permiso pero la norma o el cuándo tenían un error; corrígelo. "sin_fuente": los textos no alcanzan para decidir; deja cita vacía."""


def cargar_env():
    ruta = RAIZ / ".env"
    if ruta.exists():
        for linea in ruta.read_text().splitlines():
            if "=" in linea and not linea.lstrip().startswith("#"):
                clave, valor = linea.split("=", 1)
                os.environ.setdefault(clave.strip(), valor.strip())


def llm(mensajes, herramientas=None):
    """Devuelve el mensaje del asistente: su texto en "content" y, si pidió herramientas, "tool_calls"."""
    base = os.environ.get("INKLING_BASE_URL", "https://inkling.velum.sh/v1")
    cuerpo = {"model": os.environ.get("INKLING_MODEL", "inkling-2-mini"), "messages": mensajes, "temperature": 0}
    if herramientas:
        cuerpo["tools"] = herramientas
    pedido = urllib.request.Request(
        f"{base}/chat/completions",
        data=json.dumps(cuerpo).encode(),
        headers={"Authorization": f"Bearer {os.environ['INKLING_API_KEY']}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(pedido, timeout=180) as r:
        return json.load(r)["choices"][0]["message"]


def plano(texto):
    return re.sub(r"\s+", " ", texto.replace("-\n", "")).strip().lower()


def clave_archivo(nombre):
    """'DS-40-2012-MMA_x.pdf' -> '40/2012'; 'Ley-19300_x.pdf' -> '19300'. None si no es ley ni decreto."""
    m = re.match(r"(?:Ley|DS|DFL)-(\d+)(?:-(\d{4}))?", nombre)
    if not m:
        return None
    return f"{m[1]}/{m[2]}" if m[2] else m[1]


def leyes_citadas(norma, archivos):
    sin_puntos = norma.replace(".", "")
    return [a for a in archivos if (k := clave_archivo(a.name)) and re.search(rf"(?<![\d/]){re.escape(k)}(?![\d/])", sin_puntos)]


def articulos_citados(norma):
    numeros = set()
    for grupo in re.findall(r"art(?:ículos?|s?\.)\s*([\d.,y ]+)", norma, re.I):
        numeros |= set(re.findall(r"\d+(?:\.\d+)*", grupo))
    return numeros


def trozos(pdf):
    """Divide la ley en ventanas de VENTANA caracteres, cada una con el artículo en que empieza."""
    texto = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True, check=True).stdout
    partes = re.split(r"(?m)^\s*(?=Art[íi]culo\s+\d)", texto)
    salida = []
    for parte in partes:
        m = re.match(r"Art[íi]culo\s+([\d.]*\d)", parte)
        articulo = m[1] if m else ""
        for i in range(0, len(parte), VENTANA):
            salida.append({"archivo": pdf.name, "articulo": articulo, "texto": parte[i : i + VENTANA + 300]})
    return salida


def contexto(permiso, corpus, maximo=5):
    leyes = {a.name for a in leyes_citadas(permiso["norma"], [Path(n) for n in corpus])}
    arts = articulos_citados(permiso["norma"])
    palabras = {p for p in re.findall(r"\w{5,}", plano(permiso["nombre"] + " " + permiso["cuando"]))}
    candidatos = [t for nombre in leyes for t in corpus[nombre]]

    def puntaje(t):
        bajo = plano(t["texto"])
        return 10 * (t["articulo"].rstrip(".") in arts) + sum(p in bajo for p in palabras)

    # ponytail: búsqueda por palabras, embeddings si el catálogo crece a decenas de leyes
    return sorted(candidatos, key=puntaje, reverse=True)[:maximo]


def cita_valida(cita, trozos_usados):
    return len(cita) >= 20 and any(plano(cita) in plano(t["texto"]) for t in trozos_usados)


def verificar(permiso, corpus):
    usados = contexto(permiso, corpus)
    if not usados:
        return {"estado": "sin_fuente", "nota": "La norma citada no está en data/normativa/."}
    textos = "\n\n".join(f"### {t['archivo']}, artículo {t['articulo'] or '(preámbulo)'}\n{t['texto']}" for t in usados)
    pregunta = f"Permiso: {permiso['nombre']} ({permiso['organismo']})\nNorma citada: {permiso['norma']}\nCuándo: {permiso['cuando']}\n\nTextos:\n{textos}"
    respuesta = llm([{"role": "system", "content": SISTEMA}, {"role": "user", "content": pregunta}])["content"]
    try:
        veredicto = json.loads(respuesta[respuesta.index("{") : respuesta.rindex("}") + 1])
    except ValueError:
        return {"estado": "sin_fuente", "nota": "El agente no devolvió JSON."}
    if veredicto.get("estado") in ("verificado", "corregido") and not cita_valida(veredicto.get("cita", ""), usados):
        return {"estado": "sin_fuente", "nota": "La cita del agente no aparece en el texto legal; se descarta."}
    return veredicto


def cargar_corpus():
    return {pdf.name: trozos(pdf) for pdf in sorted(NORMATIVA.glob("leyes/*.pdf"))}


def main():
    cargar_env()
    catalogo = json.loads(CATALOGO.read_text())
    corpus = cargar_corpus()
    tareas = [("comun", p) for p in catalogo["permisos_comunes"]]
    tareas += [(t["id"], p) for t in catalogo["tipos"] for p in t.get("permisos", [])]
    tareas = [(dueno, p) for dueno, p in tareas if p["estado"] == "por_verificar"]

    def una(tarea):
        dueno, permiso = tarea
        veredicto = verificar(permiso, corpus)
        print(f"{dueno:12} {permiso['nombre'][:40]:40} {veredicto['estado']}", flush=True)
        return f"{dueno}|{permiso['nombre']}", veredicto

    with ThreadPoolExecutor(4) as pool:
        resultados = dict(pool.map(una, tareas))
    SALIDA.write_text(json.dumps(resultados, ensure_ascii=False, indent=2) + "\n")
    print(f"Escrito {SALIDA.relative_to(RAIZ)}")


def prueba():
    archivos = [Path(n) for n in ["Ley-19300_x.pdf", "DS-40-2012-MMA_x.pdf", "DS-17-2025-MMA_x.pdf", "DFL-458-1975_x.pdf", "DS-47-2020-MTT_x.pdf"]]
    citadas = [a.name for a in leyes_citadas("Ley 19.300, art. 10 letra h, y DS 40/2012 MMA, art. 3 letra h", archivos)]
    assert citadas == ["Ley-19300_x.pdf", "DS-40-2012-MMA_x.pdf"], citadas
    assert [a.name for a in leyes_citadas("DFL 458/1975, LGUC, art. 116", archivos)] == ["DFL-458-1975_x.pdf"]
    assert leyes_citadas("Ley 20.832", archivos) == []
    assert articulos_citados("DFL 458/1975, arts. 176 y 179, y art. 116") == {"176", "179", "116"}
    usados = [{"texto": "Los proyectos de\ndesarrollo urbano  que contemplen obras"}]
    assert cita_valida("proyectos de desarrollo urbano que contemplen", usados)
    assert not cita_valida("proyectos de desarrollo rural que contemplen", usados)
    print("ok")


if __name__ == "__main__":
    prueba() if "--prueba" in sys.argv else main()
