# Before submitting
1. `cp .env.example .env`, fill it in (model name from your provider), `docker compose up --build`.
2. Put 20-30 real invoices and labels.json in `real/` (keep them out of Git), then
   `docker compose run --rm -v "$PWD:/srv" worker python evaluate.py real`. Commit EVALUATION.md.
3. Record the walkthrough: upload PDF, photo, Excel, CSV and a corrupt file; show status,
   extracted JSON, a validation error, a correction, both search types, a cross-check, retry.
4. Push to GitHub/GitLab.

labels.json: {"file.pdf": {"invoice_number": "A1", "total": 115, ...}}

## Known limits
One shared API key (no user accounts). One worker. Semantic search compares vectors in the API.
Invoice splitting relies on a recognizable invoice number label.
