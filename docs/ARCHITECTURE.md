```mermaid
flowchart LR
 UI[React UI] --> API[FastAPI] --> R[(Redis queue)] --> W[Worker]
 W --> X[Text / OCR / spreadsheet] --> AI[LLM or regex] --> V[Validation]
 API --> DB[(PostgreSQL)]
 W --> DB
 API --> F[(File volume)] --> W
```
```mermaid
erDiagram
 docs ||--o{ history : has
 docs ||--o{ vectors : has
 docs { text id PK
 text name
 text path
 text status
 text text
 text result
 text errors
 text created }
 history { text doc_id
 text event
 text at }
 vectors { text doc_id
 text v }
```
Choices: one worker keeps duplicate detection consistent. Vectors are compared in the API, which suits thousands of records; use pgvector beyond that.
