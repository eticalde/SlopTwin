# Agentes

## Agente de permisos (`permisos.py`)

Confirma o corrige cada permiso «por verificar» de `apps/model/tipologias.json` con el texto de `data/normativa/leyes/`.

```bash
python3 apps/agent/permisos.py           # escribe apps/agent/permisos.json (unos 25 s)
python3 apps/agent/permisos.py --prueba  # comprobaciones sin llamar al LLM
```

Necesita `pdftotext` y las variables de `.env` en la raíz del repo. Para el hackathon `.env` va versionado con la clave personal de Diego (repo privado); después del evento hay que rotarla en Velum y sacar `.env` del repo:

```
INKLING_API_KEY=...
INKLING_BASE_URL=https://inkling.velum.sh/v1
INKLING_MODEL=inkling-2-mini
```

Cualquier API compatible con OpenAI (`/v1/chat/completions`) sirve cambiando esas variables.

**Cómo trabaja:** para cada permiso busca las leyes que cita entre los PDF, elige los trozos del artículo citado y los que comparten más palabras con el permiso, y le pide al modelo un veredicto: `verificado`, `corregido` (con la norma y el «cuándo» corregidos) o `sin_fuente`. Si la cita textual que devuelve no aparece en el PDF, el veredicto se descarta y queda `sin_fuente`. Si la ley citada no está descargada, queda `sin_fuente` sin llamar al modelo.

`apps/model/servidor.py` lee `permisos.json` al partir y lo mezcla con el catálogo; el mapa muestra el veredicto, la cita y su fuente. Hay que reiniciar el servidor después de correr el agente.

## Agente de mitigación (`mitigacion.py`)

Explica la solución del optimizador (`/api/optimizar`) y la respalda con la normativa. El optimizador decide; el agente solo explica.

Trabaja en un bucle: Inkling pide la herramienta `buscar_norma(norma, consulta)` las veces que necesite (hasta 6), lee los trozos de ley que le devuelve y escribe la explicación. Cada cita «…» se comprueba contra lo que leyó; si no aparece, se reemplaza por un aviso.

El servidor lo expone en `POST /api/explicar` (recibe la respuesta de `/api/optimizar`, tarda unos 10 a 15 s). Para probarlo solo:

```bash
python3 apps/agent/mitigacion.py optimizar.json
python3 apps/agent/mitigacion.py --prueba
```

## Redactor del borrador del IMIV (`redactor.py`)

Escribe la prosa del borrador que abre «Generar borrador IMIV»: resumen, justificación de la mitigación y supuestos, en tres secciones. Usa el mismo bucle y la misma revisión de citas que `mitigacion.py`. Las cifras y las tablas las pone el front. El servidor lo expone en `POST /api/redactar`; tarda entre 15 y 40 s, y mientras tanto el borrador muestra texto de plantilla. Prueba sin red: `python3 apps/agent/redactor.py --prueba`.
