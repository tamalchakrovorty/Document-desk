# Document Intelligence (MVP)

Supported document categories (from the business-document taxonomy): Financial & Accounting,
Legal & Compliance, Sales & Marketing, Operations & SOPs, HR & Internal Governance, and
Project & Data Records — see `app/doctypes.py` for all types and their fields.
Accepted files: PDF, images (JPG/PNG/TIFF), spreadsheets (XLSX/XLS/CSV/ODS), Word (DOCX/DOC/ODT/RTF),
PowerPoint (PPTX/PPT), data (JSON/XML), archives (ZIP), Draw.io/VSDX and AI files.

AI provider can also be set in the app (gear icon). That key is stored unencrypted in the database, so restrict database access.

UI source: frontend/ (React and Tailwind). Rebuild with `cd frontend && npm install && npm run build`.

Full stack (PostgreSQL + Redis): `DB_PASSWORD=letters-and-digits API_KEY=... docker compose up --build`, then open http://localhost:8000. Diagrams: docs/ARCHITECTURE.md.
Needs Python 3.10+ and the Tesseract binary.

    pip install -r requirements.txt
    # AI extraction (optional; without it a basic regex extractor is used). Pick one:
    #   OpenRouter: LLM_BASE_URL=https://openrouter.ai/api/v1
    #   OpenAI:     LLM_BASE_URL=https://api.openai.com/v1
    #   Claude:     LLM_BASE_URL=https://api.anthropic.com/v1
    #   Local/free: LLM_BASE_URL=http://localhost:11434/v1  (Ollama, no key)
    export LLM_BASE_URL=... LLM_MODEL=... LLM_API_KEY=...
    # Docker: docker build -t docintel . && docker run -p 8000:8000 --env API_KEY=secret docintel
    # Evaluation: python evaluate.py  (or: python evaluate.py my_labeled_folder)
    export API_KEY=choose-a-secret
    uvicorn app.main:app           # open http://localhost:8000 ; API docs at /docs
    python -m pytest

Without API_KEY the server answers only requests from the same computer (set ALLOW_NO_AUTH=1 to override, not recommended).
MAX_UPLOAD_MB sets the upload limit (default 200).

## Architecture
    React page -> FastAPI -> background worker -> text/OCR -> LLM -> validation
                     |______________ SQLite (docs, history) ______|

## Schema
docs(id, name, path, status, text, result JSON, errors JSON, created)
history(doc_id, event, at)

## Not done yet
User accounts, pgvector, evaluation on real documents, demo video.

## AI disclosure
Code generated with Claude (Anthropic). The extraction prompt is in app/core.py.
