# /// script
# requires-python = "==3.12.*"
# dependencies = ["elevenlabs", "python-dotenv", "mlx-audio", "soundfile", "numpy"]
# ///
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent.parent
BUILD = AQUI / "build"
CACHE = BUILD / "voz"
SALIDA = BUILD / "voz.wav"
FFMPEG = "/opt/homebrew/bin/ffmpeg"
TASA = 24_000
# Silencio al inicio de cada toma y margen al final, para que la frase respire entre cortes.
ENTRADA_S = 0.2
MARGEN_S = 0.35
# Más rápido que esto suena apurado: mejor acortar el texto.
TEMPO_MAX = 1.2


def fallar(texto):
    print(f"voz.py: {texto}", file=sys.stderr)
    sys.exit(1)


def huella(*partes):
    return hashlib.sha256("\x00".join(partes).encode()).hexdigest()[:16]


def duracion(ruta):
    info = sf.info(str(ruta))
    return info.frames / info.samplerate


def ajustar(origen, destino, tempo):
    filtro = f"atempo={tempo:.4f}," if tempo > 1.001 else ""
    subprocess.run(
        [FFMPEG, "-loglevel", "error", "-y", "-i", str(origen), "-af", f"{filtro}aresample={TASA}", "-ac", "1", str(destino)],
        check=True,
    )


class ElevenLabsVoz:
    def __init__(self, cfg):
        from dotenv import load_dotenv

        load_dotenv(RAIZ / ".env.local")
        if not os.environ.get("ELEVENLABS_API_KEY"):
            fallar("falta ELEVENLABS_API_KEY. Corre `npx -y @elevenlabs/cli@latest onboard init` en la raíz del repo.")
        from elevenlabs import ElevenLabs, VoiceSettings

        self.cfg = cfg
        self.cliente = ElevenLabs()
        self.ajustes = VoiceSettings(**cfg["ajustes"]) if cfg.get("ajustes") else None

    def clave(self):
        return huella("elevenlabs", self.cfg["modelo"], self.cfg["voz"], self.cfg["idioma"], json.dumps(self.cfg.get("ajustes")))

    def generar(self, texto, anterior, siguiente, destino):
        partes = self.cliente.text_to_speech.convert(
            text=texto,
            voice_id=self.cfg["voz"],
            model_id=self.cfg["modelo"],
            language_code=self.cfg["idioma"],
            output_format=f"pcm_{TASA}",
            voice_settings=self.ajustes,
            previous_text=anterior or None,
            next_text=siguiente or None,
        )
        audio = np.frombuffer(b"".join(partes), dtype="<i2")
        sf.write(str(destino), audio, TASA)


class QwenVoz:
    def __init__(self, cfg):
        self.cfg = cfg
        self.referencia = AQUI / cfg["referencia"]
        if not self.referencia.exists():
            fallar(f"falta la grabación de referencia {self.referencia}. Graba 8 a 10 s y anota su texto exacto en «transcripcion» de voz.json.")
        self.modelo = None

    def clave(self):
        ref = hashlib.sha256(self.referencia.read_bytes()).hexdigest()
        return huella("qwen", self.cfg["modelo"], self.cfg["idioma"], self.cfg["transcripcion"], ref)

    def generar(self, texto, anterior, siguiente, destino):
        if self.modelo is None:
            from mlx_audio.tts.utils import load_model

            print(f"Cargando {self.cfg['modelo']}…")
            self.modelo = load_model(self.cfg["modelo"])
        partes = list(
            self.modelo.generate(
                text=texto, ref_audio=str(self.referencia), ref_text=self.cfg["transcripcion"], lang_code=self.cfg["idioma"]
            )
        )
        audio = np.concatenate([np.array(p.audio) for p in partes])
        sf.write(str(destino), audio, partes[0].sample_rate)


PROVEEDORES = {"elevenlabs": ElevenLabsVoz, "qwen": QwenVoz}


def main():
    guion = json.loads((AQUI / "guion.json").read_text())
    cfg = json.loads((AQUI / "voz.json").read_text())
    if cfg.get("proveedor") not in PROVEEDORES:
        fallar(f"«proveedor» en voz.json debe ser uno de {', '.join(PROVEEDORES)}.")
    proveedor = PROVEEDORES[cfg["proveedor"]](cfg)
    CACHE.mkdir(parents=True, exist_ok=True)

    textos = [((t.get("voz") if "voz" in t else t["caption"]) or "").strip() for t in guion["shots"]]
    pistas = []
    inicio = 0.0
    avisos = []
    for i, toma in enumerate(guion["shots"]):
        texto = textos[i]
        largo = float(toma["seconds"])
        if texto:
            anterior = textos[i - 1] if i > 0 else ""
            siguiente = textos[i + 1] if i + 1 < len(textos) else ""
            crudo = CACHE / f"{toma['id']}-{huella(proveedor.clave(), anterior, texto, siguiente)}.wav"
            if not crudo.exists():
                print(f"  {toma['id']}: «{texto}»")
                proveedor.generar(texto, anterior, siguiente, crudo)
            disponible = largo - ENTRADA_S - MARGEN_S
            tempo = max(1.0, duracion(crudo) / disponible)
            if tempo > TEMPO_MAX:
                avisos.append(
                    f"[{toma['id']}] la frase dura {duracion(crudo):.1f} s y la toma deja {disponible:.1f} s: "
                    f"acorta «voz» o sube «seconds» en guion.json."
                )
                tempo = TEMPO_MAX
            ajustada = CACHE / f"{toma['id']}-ajustada.wav"
            ajustar(crudo, ajustada, tempo)
            pistas.append((inicio + ENTRADA_S, ajustada))
        inicio += largo

    total = inicio
    mezcla = np.zeros(int(total * TASA) + TASA, dtype=np.float32)
    for desde, ruta in pistas:
        audio, tasa = sf.read(str(ruta), dtype="float32")
        if tasa != TASA:
            fallar(f"{ruta} quedó a {tasa} Hz")
        a = int(desde * TASA)
        b = min(len(mezcla), a + len(audio))
        mezcla[a:b] += audio[: b - a]
    mezcla = mezcla[: int(total * TASA)]
    cruda = BUILD / "voz-cruda.wav"
    sf.write(str(cruda), mezcla, TASA)
    # Volumen estándar para redes (-16 LUFS), sin recortar picos.
    subprocess.run(
        [FFMPEG, "-loglevel", "error", "-y", "-i", str(cruda), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", str(SALIDA)],
        check=True,
    )
    for linea in avisos:
        print(f"AVISO: {linea}")
    print(f"Voz lista: {SALIDA} ({total:.1f} s, {len(pistas)} frases)")


if __name__ == "__main__":
    main()
