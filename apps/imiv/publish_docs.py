import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KEEP = {".pdf", ".xlsx", ".xls", ".xlsm", ".csv", ".doc", ".docx"}
MAX_BYTES = 45_000_000


def main():
    parser = argparse.ArgumentParser(description="Copia los documentos útiles de los IMIV a la carpeta versionada.")
    parser.add_argument("--src", type=Path, default=ROOT / "data" / "raw" / "imiv")
    parser.add_argument("--dst", type=Path, default=ROOT / "data" / "imiv" / "docs")
    args = parser.parse_args()

    copied = 0
    for path in sorted(args.src.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in KEEP:
            continue
        size = path.stat().st_size
        if size == 0 or size > MAX_BYTES:
            continue
        target = args.dst / path.relative_to(args.src)
        if target.exists() and target.stat().st_size == size:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        copied += 1
    print(f"{copied} archivos nuevos en {args.dst}")


if __name__ == "__main__":
    main()
