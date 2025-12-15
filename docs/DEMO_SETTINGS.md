Demo company settings (CLI)
===========================

We ship two ready-to-use CompanySettings JSON files in the project root:
- `settings-demo-jansen.json`
- `settings-demo-acme.json`

They match the `CompanySettings` schema (name, address, kvkNumber, vatId, iban, optional logo/accent/footer/defaults).

How to load a demo profile into SQLite (default `./data/factuur.db`):
```
cd /mnt/c/Factuur
# optionally: export UF_DB_PATH=/mnt/c/Factuur/data/factuur.db
npm run cli -- settings ./settings-demo-jansen.json
# or switch to the other demo
npm run cli -- settings ./settings-demo-acme.json
```

Notes
- The CLI writes into the DB used by the server; make sure the same UF_DB_PATH is set for CLI and server.
- You can edit these files or create your own copies to tweak branding (logoUrl/accentColor/footerNote) or defaults (payment terms, language).
