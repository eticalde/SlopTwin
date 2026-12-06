"""Agente que explica la solución del optimizador (/api/optimizar) y la justifica con la normativa.

El optimizador decide; este agente solo explica. Usa la herramienta buscar_norma en un bucle y
cada cita «…» de su respuesta se comprueba contra el texto legal que realmente leyó.

Uso: python3 apps/agent/mitigacion.py optimizar.json   (la respuesta de /api/optimizar)
"""
import json
import re
import sys

from permisos import cargar_corpus, cargar_env, cita_valida, clave_archivo, contexto, llm

MAX_PASOS = 6

SISTEMA = """Eres ingeniero de transporte en Chile. Explicas a un desarrollador inmobiliario las opciones que encontró un optimizador para que su proyecto cumpla el IMIV.
El optimizador entrega una frontera: para cada nivel de estacionamientos, la opción más barata en obras (UF) que cumple, o la que menos falla.
Reglas:
- Las cifras salen solo del JSON. No inventes números. Escribe siempre la unidad (%, UF, estacionamientos).
- Explica el intercambio: cuántos estacionamientos cuesta ahorrarse cuántas UF, y si alguna opción no cumple, qué falta.
- Di qué obras dependen de otro organismo: los semáforos los aprueba la UOCT; los ensanches, el SERVIU.
- Puedes usar buscar_norma para respaldar una obra con su artículo, copiando la frase exacta entre «». No repitas los criterios de costo social y saturación: el usuario ya los conoce.
- Texto simple, sin markdown ni asteriscos. Una línea de resumen y luego una línea por opción. Máximo 120 palabras."""

HERRAMIENTAS = [
    {
        "type": "function",
        "function": {
            "name": "buscar_norma",
            "description": "Busca en el texto de una ley o decreto chileno los trozos más relevantes para una consulta. Devuelve archivo, artículo y texto literal.",
            "parameters": {
                "type": "object",
                "properties": {
                    "norma": {"type": "string", "description": "Ley o decreto, p. ej. 'DS 30/2017', 'Ley 20.958', 'DFL 458/1975'"},
                    "consulta": {"type": "string", "description": "Qué buscar, en palabras clave"},
                },
                "required": ["norma", "consulta"],
            },
        },
    }
]


def resumen_para_llm(resultado):
    """El JSON del optimizador sin lo que no sirve para explicar."""
    return {
        "proyecto": {k: resultado[k] for k in ("tipo", "superficie_m2", "estacionamientos_deseados", "estacionamientos_minimo")},
        "minimo_legal": "PRMS art. 7.1.2.9, zona D: 1 estacionamiento cada 75 m² útiles",
        "costos_uf_por_obra": resultado["costos_uf"],
        "diseño_sin_obras_cumple": resultado["actual"]["cumple_sin_obras"],
        "frontera": resultado["frontera"],
    }


def explicar(resultado, corpus):
    return agente(SISTEMA, resumen_para_llm(resultado), corpus)


def agente(sistema, datos, corpus):
    """Bucle con buscar_norma: el modelo lee la ley y escribe; las citas que no leyó se descartan."""
    mensajes = [
        {"role": "system", "content": sistema},
        {"role": "user", "content": json.dumps(datos, ensure_ascii=False)},
    ]
    leidos, pasos = [], []
    for _ in range(MAX_PASOS):
        mensaje = llm(mensajes, HERRAMIENTAS)
        llamadas = mensaje.get("tool_calls") or []
        mensajes.append({"role": "assistant", "content": mensaje.get("content") or "", "tool_calls": llamadas} if llamadas else {"role": "assistant", "content": mensaje.get("content") or ""})
        if not llamadas:
            break
        for llamada in llamadas:
            args = json.loads(llamada["function"]["arguments"] or "{}")
            trozos = contexto({"nombre": "", "cuando": args.get("consulta", ""), "norma": args.get("norma", "")}, corpus, maximo=3)
            leidos += trozos
            pasos.append({"herramienta": "buscar_norma", **args, "encontrado": [f"{t['archivo']}, art. {t['articulo']}" for t in trozos]})
            respuesta = (
                [{"archivo": t["archivo"], "articulo": t["articulo"], "texto": t["texto"]} for t in trozos]
                if trozos
                else {"error": "No encontré esa norma.", "disponibles": sorted(filter(None, (clave_archivo(n) for n in corpus)))}
            )
            mensajes.append({"role": "tool", "tool_call_id": llamada["id"], "content": json.dumps(respuesta, ensure_ascii=False)})
    texto = mensajes[-1]["content"] if mensajes[-1]["role"] == "assistant" else ""
    if not texto:
        texto = llm(mensajes + [{"role": "user", "content": "Escribe ya la explicación final, sin usar más herramientas."}])["content"] or ""
    texto, descartadas = filtrar_citas(texto, leidos + [{"texto": mensajes[1]["content"]}])
    return {"texto": texto, "pasos": pasos, "citas_descartadas": descartadas}


def filtrar_citas(texto, leidos):
    """Reemplaza las citas entre comillas que no aparecen en lo que el agente leyó (la ley o el JSON del optimizador)."""
    descartadas = 0

    def revisar(m):
        nonlocal descartadas
        # Las comillas cortas son nombres o términos, no citas.
        if len(m[1]) < 20 or cita_valida(m[1], leidos):
            return m[0]
        descartadas += 1
        return "«[cita descartada: no aparece en la ley]»"

    return re.sub(r"«([^»]+)»|\"([^\"]+)\"|“([^”]+)”", lambda m: revisar([m[0], m[1] or m[2] or m[3]]), texto), descartadas


def prueba():
    leidos = [{"texto": "las medidas de\ngestión de tránsito que correspondan"}]
    texto, n = filtrar_citas("Ver «medidas de gestión de tránsito que correspondan» y «una frase que no está en la ley»", leidos)
    assert n == 1 and "«medidas de gestión" in texto and "[cita descartada" in texto, texto
    texto, n = filtrar_citas('Dice "gestión de tránsito que correspondan" y “otra frase inventada por el modelo”', leidos)
    assert n == 1 and "gestión de tránsito" in texto, texto
    assert filtrar_citas('El acceso "Navidad" empata', leidos) == ('El acceso "Navidad" empata', 0)
    print("ok")


if __name__ == "__main__":
    if "--prueba" in sys.argv:
        prueba()
    else:
        cargar_env()
        print(json.dumps(explicar(json.load(open(sys.argv[1])), cargar_corpus()), ensure_ascii=False, indent=2))
