import argparse
import subprocess
import sys
from pathlib import Path

from fetch import ZONES

ROOT = Path(__file__).resolve().parents[2]
IMIV_APP = ROOT / "apps" / "imiv"
FRONT = ROOT / "apps" / "front"


def pasos(zonas: list[str], sin_descarga: bool) -> list[tuple[list[str], Path]]:
    """Comandos que agregan o actualizan zonas de punta a punta, en orden.

    Args:
        zonas: nombres de zona de `ZONES`.
        sin_descarga: omite la descarga y la copia a data/imiv/docs/, para documentos que ya están ahí.

    Returns:
        Pares (comando, carpeta donde corre).
    """
    python = sys.executable
    descarga = [([python, str(IMIV_APP / "fetch.py"), "--zones", *zonas], ROOT)] + [
        (
            [python, str(IMIV_APP / "publish_docs.py"),
             "--src", str(ROOT / "data" / "raw" / "imiv" / zona), "--dst", str(ROOT / "data" / "imiv" / "docs" / zona)],
            ROOT,
        )
        for zona in zonas
    ]
    lectura = [
        ([python, str(IMIV_APP / script), *zonas], ROOT)
        for script in ("conteos.py", "ubicar.py", "informes.py", "ocr.py", "informes_asistido.py")
    ]
    front = [(["npm", "run", "data:imiv"], FRONT)]
    return ([] if sin_descarga else descarga) + lectura + front


def main() -> int:
    """Corre los pasos de `pasos` y se detiene en el primero que falla.

    Returns:
        0 si todos terminan bien; si no, el código de salida del paso que falló.
    """
    parser = argparse.ArgumentParser(description="Agrega o actualiza zonas de IMIV, desde la descarga hasta los datos del front.")
    parser.add_argument("zonas", nargs="+", choices=list(ZONES))
    parser.add_argument("--sin-descarga", action="store_true", help="Usa los documentos que ya están en data/imiv/docs/")
    args = parser.parse_args()
    for comando, carpeta in pasos(args.zonas, args.sin_descarga):
        programa, *argumentos = comando
        print(f"$ {Path(programa).name} {' '.join(Path(a).name if a.endswith('.py') else a for a in argumentos)}", flush=True)
        codigo = subprocess.run(comando, cwd=carpeta).returncode
        if codigo != 0:
            print(f"Falló el paso anterior (código {codigo}); no se corren los siguientes.")
            return codigo
    return 0


if __name__ == "__main__":
    sys.exit(main())
