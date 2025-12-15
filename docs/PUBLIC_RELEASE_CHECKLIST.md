Public Release Checklist (Sanitized)
====================================

Use this when preparing the public repo (`chabeaukachu/Uurtje-Factuurtje-public`). The goal: no secrets, no personal data, no runtime artifacts, and clear disclaimers.

Mandatory
---------
- Rotate any credentials that ever lived in `.env` or generated context files (OpenAI, WhatsApp tokens, verify tokens). Assume past values are compromised.
- Ensure `.env`, `.env.*`, `data/`, `out/`, `FACTUUR_FULL_CONTEXT.txt`, and any PDFs/DBs are **not** committed.
- Verify `.env.example` only has placeholders; do not add real keys.
- Confirm `make_full_context.py` excludes secrets (done) and that `FACTUUR_FULL_CONTEXT.txt` is gitignored.
- Add a LICENSE (MIT here) so the public repo has clear terms.

Create a clean public snapshot
------------------------------
1) From the private repo root, copy a sanitized tree without history or secrets:
   ```bash
   mkdir -p ../uurtje-factuurtje-public-clean
   rsync -a --exclude '.git' --exclude '.env' --exclude 'data' --exclude 'out' --exclude 'FACTUUR_FULL_CONTEXT.txt' ./ ../uurtje-factuurtje-public-clean/
   ```
2) In the new folder:
   ```bash
   cd ../uurtje-factuurtje-public-clean
   git init
   git add .
   git commit -m "Initial public-safe release"
   git remote add origin git@github.com:chabeaukachu/Uurtje-Factuurtje-public.git
   git push -u origin main   # or your preferred default branch
   ```

Sanity checks before pushing public
-----------------------------------
- `git ls-files | grep -E '\\.env|\\.db|\\.sqlite|\\.pdf'` should return nothing.
- `rg -n "sk-"` and `rg -n "EAAS"` should show no hits.
- README includes disclaimers: not a full boekhoudpakket, user responsible for archiving/tax, no secrets included.
- `.gitignore` covers data/, out/, DB/PDF files, generated context.
- Optionally run `npm test` to ensure the public snapshot builds and tests pass.

If history must be retained (not recommended)
---------------------------------------------
- Use `git filter-repo` or BFG to purge any leaked files/keys from history, then force-push. Still rotate keys.
