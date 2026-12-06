# Video de Inercia

Graba el video de la demo (43 s, con voz en off y subtítulos quemados) manejando la app de verdad con Playwright. Como la interfaz sigue cambiando, el video se regenera completo con un solo comando y sin pasos a mano.

## Antes de grabar

- El front corriendo en http://localhost:5180 (`npm run dev` en `apps/front`).
- El modelo corriendo en http://localhost:8765.
- Google Chrome instalado (el mapa necesita GPU), `ffmpeg` y `ffprobe` en el PATH (en este Mac, `/opt/homebrew/bin`), y las dependencias de `apps/front` instaladas (`npm install`).

Si el front o el modelo no responden, el script se detiene antes de grabar y dice cuál falta. Para usar otros puertos: `INERCIA_FRONT=http://localhost:5199 INERCIA_MODELO=http://localhost:8766 ./grabar.sh`.

## El comando

```bash
cd pitch/video
./grabar.sh
```

Tarda unos 2 minutos: la toma del borrador espera fuera de cámara a que el agente termine de redactar (entre 10 y 45 s). Cada vez borra las salidas anteriores y parte de cero.

## Lo que sale

| Archivo | Para qué |
|---|---|
| `inercia-demo-16x9.mp4` | Proyector, 1920x1080 |
| `inercia-demo-4x5.mp4` | Feed de LinkedIn, 1080x1350: bandas apiladas (arriba el mapa alrededor del terreno y debajo los trozos de la hoja que importan; en «¿Dónde cabe?», la franja del deslizador arriba y la comuna entera abajo) y el subtítulo en una franja |
| `frames/16x9/`, `frames/4x5/` | Un cuadro por segundo de cada video, para revisarlos de una mirada |
| `build/` | Intermedios: cuadros grabados, secuencias, subtítulos, `montaje.sh` con los pasos de ffmpeg. No se sube a git |

Los dos videos son H.264, yuv420p, con la voz en AAC y faststart. `grabar.sh` revisa al final que midan lo que deben, duren menos de 60 s y pesen menos de 30 MB.

## La voz

`grabar.sh` corre `uv run voz.py`, que lee [`voz.json`](voz.json) y genera una frase por toma. Cada frase parte 0,2 s después del corte, se acelera hasta 1,2x si hace falta para caber en su toma y la pista final queda a −16 LUFS. Las frases generadas se guardan en `build/voz/` y solo se vuelven a pedir si cambia el texto, la voz o el modelo.

- Proveedor por defecto: ElevenLabs (`eleven_v4`, voz chilena «Vicente Valdés» de la Voice Library). La key va en `.env.local` en la raíz del repo; para crearla, corre `npx -y @elevenlabs/cli@latest onboard init` ahí. Nunca la pongas en `voz.json`.
- Alternativa local sin internet: `"proveedor": "qwen"` con `modelo`, `referencia` (un wav de 8 a 10 s de una voz humana, con permiso de su dueño), `transcripcion` e `idioma: "spanish"`.
- Lo que dice la voz sale del campo `voz` de cada toma en `guion.json`, o del subtítulo si no hay `voz`. Conviene un texto más corto que el subtítulo y con los números en palabras. Si una frase no cabe, el script avisa con el id de la toma.
- Para grabar sin voz: `INERCIA_SIN_VOZ=1 ./grabar.sh`.

## Cambiar subtítulos y duraciones

Todo sale de [`guion.json`](guion.json). En cada toma:

- `caption`: el subtítulo. Se parte solo en dos líneas.
- `seconds`: lo que dura la toma en el video. La última pausa de la toma se estira o se acorta para completarla.
- `pausas` (opcional): las pausas intermedias, en segundos. Por ejemplo, en `01-gancho`, `antes` es lo que se sostiene antes de usar la opción y `antes_de_volver` lo que pasa entre que cumple y el clic en «‹ Resumen»; en `02-donde-cabe`, `antes` es lo que se sostiene antes de mover el deslizador y `entre_teclas` el tiempo entre cada paso; en `08-borrador`, `desplazamiento` es lo que tarda el borrador en bajar; en `09-cierre`, `fundido` es el fundido desde la toma anterior.
- `debe_mostrar` (opcional): textos con las cifras del subtítulo, por ejemplo `["100 %"]`. Al final de la toma, antes de apagar la cámara, el script los busca con `getByText` y exige que se vean en pantalla sin desplazar (da lo mismo si el espacio es normal o duro). Si no están, la grabación se detiene con el id de la toma y el texto que faltó.
- `debe_contar` (opcional): para cifras que son una cantidad de cosas, como los 13 capítulos del borrador. Cada entrada dice `rol` y `nombre` (regex del nombre accesible) para `getByRole`, y la `cantidad` esperada; se cuenta dentro del diálogo abierto, si hay uno.
- `titulo` y `bajada` (solo en `09-cierre`): el texto de la tarjeta final.
- `setup`: la descripción de la toma para personas. El script no la lee.

Si una toma filmada dura más que `seconds` (por ejemplo, si «Buscar cómo cumplir» se demora), se corta el medio de la espera, nunca el final. Si la toma no tiene espera marcada, se acelera pareja y el script lo avisa.

Después de cambiar el JSON, vuelve a correr `./grabar.sh`.

### Las cifras se revisan solas

Las cifras de los subtítulos (60.000 m², 100 %, 26,9 horas, 48 combinaciones, 1.813 estacionamientos, 300 UF, 13 capítulos) salen de la app, que sigue cambiando. Por eso cada toma con cifra trae su `debe_mostrar` o `debe_contar`, y la grabación falla si la pantalla ya no la muestra:

```
[04-veredicto] La pantalla no muestra «100 %» al final de la toma (getByText(/(?<![\d.,])100[\s\u00a0\u202f]*%/)).
    Si la app cambió la cifra, corrige el subtítulo «No cumple: Av. La Palmilla queda al 100 % de su capacidad» y su debe_mostrar/debe_contar en guion.json.
```

Para arreglarlo, mira qué muestra ahora la app y cambia la cifra en `caption` y en `debe_mostrar`. Si escribes un subtítulo nuevo con una cifra y no la agregas a `debe_mostrar`, el script avisa (`AVISO: el subtítulo trae «…» y ni debe_mostrar ni debe_contar lo comprueban`). «DS 30» no cuenta como cifra. También avisa si una cifra comprobada queda fuera del encuadre 4:5. Para que una cifra no se parta entre dos líneas (por ejemplo «300 / UF»), escribe el espacio como `\u00a0` en `caption`.

## Cuando una toma falla

El error dice la toma y el localizador que no encontró, por ejemplo:

```
[05-movilidad] Falló: esperar que se vea getByRole('button', { name: 'Ver tiempo perdido en el mapa y en detalle' })
```

Eso pasa cuando cambia un texto o un nombre accesible en la interfaz. Para arreglarlo:

1. Abre `grabar.mjs` y busca la toma en `TOMAS`. Cada toma tiene `preparar` (fuera de cámara), `filmar` (lo que queda en el video) y `encuadre` (qué parte de la pantalla va en la versión 4:5).
2. Cambia el nombre en el `getByRole` / `getByText` por el nuevo. Los localizadores siguen el estilo de `apps/front/e2e/`: rol y nombre accesible, parámetros de URL y `window.__inercia`, nunca coordenadas.
3. Para probar solo esa toma sin regrabar las demás: `TOMAS=05-movilidad node grabar.mjs && bash build/montaje.sh` (se pueden dar varias separadas por coma). Si `build/` no trae las demás tomas de una corrida anterior, graba igual pero no arma `build/montaje.sh`: mira los cuadros en `build/cuadros/05-movilidad/`. Con `TRAZA=1` el script anota la hora de cada paso, útil cuando una toma se alarga. Al final, corre `./grabar.sh` completo.

### La hoja y el subtítulo

La app es una hoja angosta a la izquierda sobre el mapa. La evaluación abre en un resumen (la respuesta y una fila por categoría) y cada fila abre su página encima, con «‹ Resumen» para volver. Las tomas no usan «Ampliar la hoja»: en las páginas agrega una columna de categorías y deja el contenido igual de angosto. El recuadro del subtítulo 16:9 se mide para cada toma antes de grabar (se angosta al ancho de sus líneas) y `sobreElSubtitulo` desplaza la hoja si lo que la toma muestra quedaría debajo; si no alcanza, la toma falla y lo dice. En el 4:5 el subtítulo va en su franja y no tapa nada.

En el 4:5 cada toma usa una banda fija de la hoja, así que lo que importa al comienzo y al final de la toma tiene que caer en esa misma banda. `01-gancho` parte en «Ajustar proyecto» con la opción que cumple a la altura donde, de vuelta en el resumen, queda la fila «Tránsito · DS 30»; `06-buscar` deja «Cómo hacer que cumpla» al pie de la hoja y no la mueve, para que el resumen de la búsqueda aparezca bajo el botón; `07-cumple` deja la opción a `ALTO_SOBRE_OPCION` px del borde de arriba del contenido.

Para agregar una toma nueva: súmala a `guion.json` y agrega su entrada en `TOMAS` con el mismo id; si falta, el script lo dice antes de grabar.

Los avisos (`AVISO:`) no detienen la grabación, pero conviene leerlos: dicen, por ejemplo, que el ejemplo ya no da «No cumple», que una toma se tuvo que acelerar o que quedó en cuadro algo que el guion pide no mostrar.
