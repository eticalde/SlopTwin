# Video de Inercia

Graba el video de la demo (41 s, mudo, con subtítulos quemados) manejando la app de verdad con Playwright. Como la interfaz sigue cambiando, el video se regenera completo con un solo comando y sin pasos a mano.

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
| `inercia-demo-4x5.mp4` | Feed de LinkedIn, 1080x1350: bandas apiladas (el mapa y los trozos del panel que importan; en «¿Dónde cabe?», la franja del deslizador arriba y la comuna entera abajo) y el subtítulo en una franja |
| `frames/16x9/`, `frames/4x5/` | Un cuadro por segundo de cada video, para revisarlos de una mirada |
| `build/` | Intermedios: cuadros grabados, secuencias, subtítulos, `montaje.sh` con los pasos de ffmpeg. No se sube a git |

Los dos videos son H.264, yuv420p, sin audio y con faststart. `grabar.sh` revisa al final que midan lo que deben, duren menos de 60 s y pesen menos de 30 MB.

## Cambiar subtítulos y duraciones

Todo sale de [`guion.json`](guion.json). En cada toma:

- `caption`: el subtítulo. Se parte solo en dos líneas.
- `seconds`: lo que dura la toma en el video. La última pausa de la toma se estira o se acorta para completarla.
- `pausas` (opcional): las pausas intermedias, en segundos. Por ejemplo, en `02-donde-cabe`, `antes` es lo que se sostiene antes de mover el deslizador y `entre_teclas` el tiempo entre cada paso; en `08-borrador`, `desplazamiento` es lo que tarda en bajar hasta el capítulo a; en `09-cierre`, `fundido` es el fundido desde la toma anterior.
- `debe_mostrar` (opcional): textos con las cifras del subtítulo, por ejemplo `["93 %"]`. Al final de la toma, antes de apagar la cámara, el script los busca con `getByText` y exige que se vean en pantalla sin desplazar (da lo mismo si el espacio es normal o duro). Si no están, la grabación se detiene con el id de la toma y el texto que faltó.
- `debe_contar` (opcional): para cifras que son una cantidad de cosas, como los 13 capítulos del borrador. Cada entrada dice `rol` y `nombre` (regex del nombre accesible) para `getByRole`, y la `cantidad` esperada; se cuenta dentro del diálogo abierto, si hay uno.
- `titulo` y `bajada` (solo en `09-cierre`): el texto de la tarjeta final.
- `setup`: la descripción de la toma para personas. El script no la lee.

Si una toma filmada dura más que `seconds` (por ejemplo, si «Buscar cómo cumplir» se demora), se corta el medio de la espera, nunca el final. Si la toma no tiene espera marcada, se acelera pareja y el script lo avisa.

Después de cambiar el JSON, vuelve a correr `./grabar.sh`.

### Las cifras se revisan solas

Las cifras de los subtítulos (60.000 m², 93 %, 18,8 horas, 48 combinaciones, 300 UF, 13 capítulos) salen de la app, que sigue cambiando. Por eso cada toma con cifra trae su `debe_mostrar` o `debe_contar`, y la grabación falla si la pantalla ya no la muestra:

```
[04-veredicto] La pantalla no muestra «93 %» al final de la toma (getByText(/(?<![\d.,])93[\s\u00a0\u202f]*%/)).
    Si la app cambió la cifra, corrige el subtítulo «No cumple: Av. La Palmilla queda al 93 % de su capacidad» y su debe_mostrar/debe_contar en guion.json.
```

Para arreglarlo, mira qué muestra ahora la app y cambia la cifra en `caption` y en `debe_mostrar`. Si escribes un subtítulo nuevo con una cifra y no la agregas a `debe_mostrar`, el script avisa (`AVISO: el subtítulo trae «…» y ni debe_mostrar ni debe_contar lo comprueban`). «DS 30» no cuenta como cifra. También avisa si una cifra comprobada queda fuera del encuadre 4:5.

## Cuando una toma falla

El error dice la toma y el localizador que no encontró, por ejemplo:

```
[05-movilidad] Falló: esperar que se vea getByRole('button', { name: 'Ver tiempo perdido en el mapa y en detalle' })
```

Eso pasa cuando cambia un texto o un nombre accesible en la interfaz. Para arreglarlo:

1. Abre `grabar.mjs` y busca la toma en `TOMAS`. Cada toma tiene `preparar` (fuera de cámara), `filmar` (lo que queda en el video) y `encuadre` (qué parte de la pantalla va en la versión 4:5).
2. Cambia el nombre en el `getByRole` / `getByText` por el nuevo. Los localizadores siguen el estilo de `apps/front/e2e/`: rol y nombre accesible, parámetros de URL y `window.__inercia`, nunca coordenadas.
3. Para probar solo esa toma sin regrabar las demás: `TOMAS=05-movilidad node grabar.mjs && bash build/montaje.sh`. Al final, corre `./grabar.sh` completo.

Para agregar una toma nueva: súmala a `guion.json` y agrega su entrada en `TOMAS` con el mismo id; si falta, el script lo dice antes de grabar.

Los avisos (`AVISO:`) no detienen la grabación, pero conviene leerlos: dicen, por ejemplo, que el ejemplo ya no da «No cumple», que una toma se tuvo que acelerar o que quedó en cuadro algo que el guion pide no mostrar.
