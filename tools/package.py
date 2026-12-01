"""Build the Foundry module and its install manifest with Python 3 only."""
import argparse
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
RUNTIME_DIRS = ("scripts", "styles", "assets", "lang", "templates", "packs")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", help="require this exact release tag (vX.Y.Z)")
    args = parser.parse_args()
    manifest = json.loads((ROOT / "module.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version):
        parser.error("module version must be a stable X.Y.Z version")
    tag = f"v{version}"
    if args.tag is not None and args.tag != tag:
        parser.error(f"tag must match module version: expected {tag}")
    base = manifest["url"].rstrip("/")
    manifest["manifest"] = f"{base}/releases/latest/download/module.json"
    manifest["download"] = f"{base}/releases/download/{tag}/CPGK.zip"
    contents = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    files = {}
    for directory in RUNTIME_DIRS:
        for path in (ROOT / directory).rglob("*"):
            name = path.relative_to(ROOT)
            if path.is_symlink():
                parser.error(f"symlink not supported in package: {name}")
            if path.is_file() and not any(p.startswith(".") for p in name.parts):
                files[name.as_posix()] = path
    for field in ("esmodules", "scripts", "styles"):
        for entry in manifest.get(field, []):
            if entry not in files:
                parser.error(f"missing {field} entry: {entry}")

    DIST.mkdir(exist_ok=True)
    archive = DIST / "CPGK.zip"
    with ZipFile(archive, "w") as package:
        # Fixed entry metadata and ordering make identical inputs reproducible.
        for name in ["module.json", *sorted(files)]:
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            package.writestr(info, contents if name == "module.json" else files[name].read_bytes(), ZIP_DEFLATED)
    with ZipFile(archive) as package:
        if package.testzip() is not None or package.read("module.json") != contents:
            raise ValueError("ZIP validation failed")
    (DIST / "module.json").write_bytes(contents)
    print(f"Built {tag}: dist/module.json and dist/CPGK.zip ({len(files) + 1} entries)")


if __name__ == "__main__":
    main()
