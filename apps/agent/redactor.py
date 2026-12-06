"""Agente que redacta la prosa del borrador del IMIV: resumen, justificación de la mitigación y supuestos.

Las cifras y las tablas del borrador las arma el front con los datos del gemelo; este agente solo escribe
los párrafos, con el mismo bucle y la misma revisión de citas que mitigacion.py.

Uso: python3 apps/agent/redactor.py datos.json   (lo que el front manda a /api/redactar)
"""
import json
import re
import sys

from mitigacion import agente
from permisos import cargar_corpus, cargar_env

SECCIONES = {"RESUMEN": "resumen", "MITIGACION": "mitigacion", "SUPUESTOS": "supuestos"}

SISTEMA = """Eres ingeniero de transporte en Chile y redactas el borrador de un IMIV (DS 30/2017 MTT) a partir de lo que simuló un gemelo digital.
Recibes un JSON con el proyecto, sus indicadores por período, la opción de mitigación elegida (puede ser null) y los supuestos del modelo.
Reglas:
- Las cifras salen solo del JSON. No inventes números. Escribe siempre la unidad.
- Puedes usar buscar_norma para respaldar una exigencia o una obra con su artículo, copiando la frase exacta entre «».
- Registro de informe técnico, en tercera persona, sin markdown ni asteriscos. No menciones el JSON ni los datos que faltan en él.
- Usa «» solo para citas literales de la ley; los nombres de secciones o calles van sin comillas.
Escribe exactamente tres secciones, cada una precedida por su marcador en una línea propia:
RESUMEN:
Un párrafo de hasta 90 palabras: qué es el proyecto, su categoría de IMIV, si cumple los criterios del art. 3.6.11 y con qué opción.
MITIGACION:
Hasta 120 palabras: por qué las medidas de la opción elegida resuelven el impacto, quién las aprueba (UOCT los semáforos, SERVIU los ensanches) y su costo. Si no hay opción elegida, di qué criterio falla y que el siguiente paso es buscar medidas en la sección Cómo hacer que cumpla; no hables de organismos ni costos.
SUPUESTOS:
Hasta 80 palabras: los supuestos y límites del modelo en lenguaje claro, y lo que debe aportar el consultor (mediciones de terreno, períodos de fin de semana, peatones y ciclistas)."""


def separar(texto):
    """Corta el texto del modelo en sus tres secciones. Si no trae los marcadores, todo va al resumen."""
    partes = re.split(r"^\s*(RESUMEN|MITIGACI[OÓ]N|SUPUESTOS)\s*:\s*", texto, flags=re.M | re.I)
    secciones = {v: "" for v in SECCIONES.values()}
    if len(partes) < 3:
        secciones["resumen"] = texto.strip()
        return secciones
    for marcador, cuerpo in zip(partes[1::2], partes[2::2]):
        clave = SECCIONES[marcador.upper().replace("Ó", "O")]
        secciones[clave] = cuerpo.strip()
    return secciones


def redactar(datos, corpus):
    respuesta = agente(SISTEMA, datos, corpus)
    return {**separar(respuesta["texto"]), "pasos": respuesta["pasos"], "citas_descartadas": respuesta["citas_descartadas"]}


def prueba():
    s = separar("RESUMEN:\nEl mall induce 600 veh/h.\n\nMitigación: Reprogramar el semáforo.\nSUPUESTOS:\nSolo día laboral.")
    assert s == {"resumen": "El mall induce 600 veh/h.", "mitigacion": "Reprogramar el semáforo.", "supuestos": "Solo día laboral."}, s
    assert separar("Texto sin marcadores.") == {"resumen": "Texto sin marcadores.", "mitigacion": "", "supuestos": ""}
    print("ok")


if __name__ == "__main__":
    if "--prueba" in sys.argv:
        prueba()
    else:
        cargar_env()
        print(json.dumps(redactar(json.load(open(sys.argv[1])), cargar_corpus()), ensure_ascii=False, indent=2))
