import os

# Project root (pas aan als nodig, maar dit werkt als je het script in de root zet)
ROOT = os.path.abspath(".")
OUTPUT = os.path.join(ROOT, "FACTUUR_FULL_CONTEXT.txt")
OUTPUT_FILENAME = os.path.basename(OUTPUT)
THIS_FILE = os.path.basename(__file__)

# Mappen die we willen overslaan
EXCLUDE_DIRS = {
    ".git",
    "node_modules",
    ".idea",
    ".vscode",
    "dist",
    "build",
    "coverage",
    ".nyc_output",
    ".turbo",
    ".DS_Store",
    ".husky",
    ".github",
    ".gradle",
    ".android",
    "data",  # runtime data (SQLite, etc.)
    "out",   # generated PDFs/outputs
}

# Bestands-extensies die we willen overslaan (binaries / grote zooi)
EXCLUDE_EXTS = {
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico",
    ".mp3", ".wav", ".ogg", ".mp4", ".mov", ".avi",
    ".ttf", ".otf", ".woff", ".woff2",
    ".keystore", ".so", ".dll", ".exe",
    ".jar", ".aar", ".bin",
    ".pdf",  # gegenereerde PDFs hoeven niet in de context
    ".log",
    ".db",   # SQLite databases
    ".sqlite",
    ".pem",  # keys/certs
    ".key",
}

# Bestanden die we expliciet willen overslaan (geheimen / gegenereerde context)
EXCLUDE_FILES = {
    OUTPUT_FILENAME,
    THIS_FILE,
    ".env",
    ".env.local",
    ".env.development",
    ".env.production",
    ".env.test",
}

def should_skip_file(path: str) -> bool:
    ext = os.path.splitext(path)[1].lower()
    if ext in EXCLUDE_EXTS:
        return True

    basename = os.path.basename(path)
    if basename in EXCLUDE_FILES:
        return True

    # Sla alle .env* bestanden over behalve .env.example
    if basename.startswith(".env") and not basename.endswith(".example"):
        return True

    return False


def iter_files():
    for dirpath, dirnames, filenames in os.walk(ROOT):
        # Directories filteren
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_DIRS]

        for filename in filenames:
            full_path = os.path.join(dirpath, filename)
            rel_path = os.path.relpath(full_path, ROOT)

            if should_skip_file(full_path):
                continue

            yield rel_path, full_path


def main():
    print(f"📦 Project root: {ROOT}")
    print(f"📝 Schrijf naar: {OUTPUT}")

    with open(OUTPUT, "w", encoding="utf-8") as out:
        out.write(
            "# FACTUUR PROJECT CONTEXT\n"
            "# Dit bestand is automatisch gegenereerd voor Codex / LLM context.\n"
            "# Repo: Uurtje-Factuurtje (WhatsApp offerte/factuur assistent)\n\n"
        )

        for rel_path, full_path in iter_files():
            try:
                with open(full_path, "r", encoding="utf-8") as f:
                    content = f.read()
            except UnicodeDecodeError:
                # Sla rare binaire/encoded files gewoon over
                print(f"⚠️  Skip (encoding): {rel_path}")
                continue

            out.write("\n\n")
            out.write("=== FILE: " + rel_path + " ===\n")
            out.write(content)
            out.write("\n")

    print("✅ Klaar! Context geschreven naar:", OUTPUT)


if __name__ == "__main__":
    main()
