# Brainstorming: datos disponibles → ideas

Pregunta del track: *¿cómo reducir la congestión sin mover el taco a otra calle? Pruébalo con un gemelo digital.*

Los detalles de cada fuente (enlaces, tamaños y estado) están en [FUENTES.md](FUENTES.md).

## 1. Qué tipos de datos tenemos

| Tipo de dato | Qué responde | Fuente | Frescura | Resolución |
|---|---|---|---|---|
| **Red vial** | Por dónde se puede ir: pistas, sentidos, semáforos | OpenStreetMap | Noviembre 2026 | Calle por calle |
| **Oferta de transporte público** | Qué recorridos pasan, cada cuánto y por dónde | GTFS DTPM, Croma (`route`, `routes-search`) | Noviembre 2026 | Paradero y franja horaria |
| **Demanda real de transporte público** | Quién va de dónde a dónde y a qué hora | Viajes y etapas bip! (DTPM) | Abril 2026, más 8 cortes anteriores (desde 2022) | Viaje individual, zona 777, media hora |
| **Velocidad histórica de buses** | Dónde y cuándo se forma el taco | Etapas bip! (subida y bajada entre paraderos) | Abril 2026, más 8 cortes anteriores (desde 2022) | Tramo entre paraderos y media hora |
| **Velocidad de buses en vivo** | Cómo está la calle ahora | Croma `stop-arrivals` (patente y distancia) | En vivo | Bus por bus, cada minuto |
| **Velocidad de autos en vivo** | Lo mismo, para autos | TomTom (cuota diaria gratis) | En vivo | Segmento |
| **Demanda en auto** | Quién va en auto de dónde a dónde | EOD 2012 | 2012 (vieja) | Zona EOD y hora |
| **Territorio** | Dónde vive la gente y dónde están los colegios | Censo 2024, Mineduc 2026 | 2024–2026 | Manzana y establecimiento |
| **Siniestros** | Dónde chocan y atropellan | CONASET | 2020–2025 | Punto |
| **Normativa** | Qué se puede hacer legalmente | Croma: Ley Chile, Dirección del Trabajo, Contraloría | Al día | Norma y dictamen |

**Prueba de Croma en vivo (5-12-2026, 18:00, paradero PC1016 / Metro Tobalaba):** dos lecturas separadas por 109 segundos dieron 12 velocidades de buses en Apoquindo hacia el poniente. La mediana fue 19 km/h, con un rango de 7 a 28 km/h. Costó 20 créditos. Los datos crudos están en `data/croma/`.

**Lo fuerte:** el transporte público y la congestión medida con buses (histórica y en vivo). **Lo débil:** la demanda en auto, que es de 2012; no hay conteos vehiculares.

## 2. Ideas que salen de los datos

### A. Usar los datos que solo nosotros vamos a tener

1. **Experimento natural: «¿se movió el taco?»**
   Hay 9 cortes de velocidad de buses: agosto 2022, abril 2023, agosto 2023, noviembre 2023, abril 2024, noviembre 2024, octubre 2025, noviembre 2025 y abril 2026. La idea es buscar un cambio real ocurrido entre dos cortes (una pista solo bus, una obra, un cambio de sentido) y medir si las calles vecinas se pusieron más lentas. Después se reproduce el mismo cambio en el gemelo y se compara.
   - Responde la pregunta del track con datos reales y además valida el gemelo.
   - Datos: etapas bip! (varios cortes), GTFS y OSM.
   - Riesgo: encontrar un cambio que esté bien identificado. Una búsqueda rápida de noticias de vías exclusivas del período lo resuelve.

2. **Red de sensores gratis: buses como termómetro del taco**
   Unas 6.000 micros son sondas GPS. Croma da la velocidad en vivo con patente y distancia, y las etapas dan la histórica. El gemelo se calibra con la calle de hoy, y la demo muestra «el gemelo comparado con la realidad, ahora».
   - Es la base de cualquier otra idea; también funciona como producto por sí solo para la UOCT o los municipios.
   - Datos: Croma `stop-arrivals` y etapas.

3. **Apelotonamiento de buses**
   Croma muestra dos buses del mismo recorrido llegando juntos. Un bus apelotonado ocupa pista, llega lleno y el siguiente va vacío. Un control de intervalo (retener unos segundos al bus que va adelantado) reduce las detenciones y los bloqueos en paraderos. Ese taco desaparece sin irse a ninguna parte.
   - Datos: Croma en vivo, más las frecuencias de `routes-search`.

### B. Bajar o repartir la demanda (el taco no se va a otra calle porque hay menos autos)

4. **Horarios escalonados con la forma real de la punta**
   Los viajes bip! por media hora y zona de destino muestran qué zonas reciben una punta más aguda (El Golf, Sanhattan, Ciudad Empresarial). La idea es simular que el X % de los trabajadores de esa zona llega 30 minutos antes o después, y medir el efecto en velocidad y hacinamiento.
   - Gancho con Buk (turnos) y respaldo legal en la ley de 40 horas (bandas horarias), consultable con Croma.
   - Datos: viajes bip!, Censo y Ley Chile.

5. **Cambio modal dirigido**
   Cruzar la EOD (pares origen-destino en auto) con el GTFS y los viajes bip! para encontrar los pares donde el transporte público ya es competitivo y aun así la gente va en auto. Ahí conviene concentrar los incentivos: menos autos, sin trasladar nada.
   - Datos: EOD 2012 (con el riesgo de que esté vieja), GTFS y bip!.

6. **Taco escolar**
   Colegios (Mineduc) más la comuna de residencia de los alumnos, para estimar viajes escolares en auto. Las medidas a simular son entradas escalonadas por colegio o un furgón compartido. La fila en la puerta del colegio que bloquea pistas se modela como una cola.
   - Datos: Mineduc, OSM y Censo.

### C. Repartir mejor la calle y la red

7. **Pista solo bus medida en personas**
   Las etapas dan los pasajeros por corredor y media hora, y la velocidad de los buses. Con eso se calcula dónde una pista exclusiva ahorra más horas-persona, y el gemelo muestra si el taco de autos se va a las calles paralelas. Lleva el mapa de diferencias por calle.
   - Datos: etapas, GTFS y OSM.

8. **Ruteo social frente al «efecto Waze»**
   Es la idea original. Sus datos más débiles son la demanda en auto (2012) y la calibración (TomTom).

9. **Semáforos *max-pressure* o control perimetral**
   Muy técnico y atractivo, pero no tenemos los planes de semáforos reales de la UOCT. Habría que suponerlos.

### D. Agentes (para conectar con los otros tracks)

10. **Agente evaluador de medidas**
    Un concejal o vecino escribe «¿qué pasa si cierro esta calle a los autos en la mañana?». El agente:
    1. Revisa si es legal (Ley Chile y Contraloría, vía Croma).
    2. Corre el gemelo.
    3. Muestra el mapa de diferencias: dónde mejora y adónde se va el taco.
    4. Redacta una minuta.

    Junta todo en una demo conversacional.

11. **Taco y siniestros**
    Cruzar los puntos críticos de CONASET con las caídas de velocidad de los buses. ¿Cuánto taco no recurrente generan los choques? Se simula un tiempo de despeje más corto.

## 3. Cómo elegir

| Idea | Datos reales | Responde «sin mover el taco» | Demo vistosa | Factible en 18 h |
|---|---|---|---|---|
| 1. Experimento natural | ●●● | ●●● | ●● | ●● |
| 2. Buses como sensores | ●●● | ● (es infraestructura) | ●●● | ●●● |
| 3. Apelotonamiento | ●●● | ●● | ●● | ●● |
| 4. Horarios escalonados | ●●● | ●●● | ●● | ●●● |
| 7. Pista solo bus en personas | ●●● | ●●● | ●●● | ●● |
| 8. Ruteo social | ● | ●●● | ●●● | ●● |
| 10. Agente evaluador | ●● | ●●● | ●●● | ●● |

**Combinación candidata:** la 2 como base (el gemelo calibrado en vivo), la 4 o la 7 como intervención, la 1 como validación con un caso real y la 10 como interfaz para la demo.
