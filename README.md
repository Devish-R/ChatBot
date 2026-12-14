# DocuMind AI — Enterprise AI Document Chatbot

An enterprise-grade, privacy-first **AI Document Chatbot** that enables authenticated users to upload private PDF documents, process and index them into vector embeddings, and ask questions answered **strictly** from their own uploaded documents with page-level citations.

---

## 1. Project Overview

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide React
- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2.0, Pydantic v2, Alembic, PyMuPDF (`fitz`)
- **Authentication:** Argon2id password hashing (`pwdlib[argon2]`) and 30-minute HS256 JWTs (`PyJWT`)
- **Database:** AWS RDS PostgreSQL (`document_chatbot`) with `pgvector` (`vector(1024)`)
- **Document Storage:** Amazon S3 (private bucket, `AES256` server-side encryption, user-scoped keys)
- **AI / ML:** Amazon Bedrock Runtime via `boto3`:
  - **Embeddings:** Amazon Titan Text Embeddings V2 (`amazon.titan-embed-text-v2:0`, 1024 dimensions)
  - **LLMs:** Amazon Nova Micro (`apac.amazon.nova-micro-v1:0`), Amazon Nova Lite (`apac.amazon.nova-lite-v1:0`), Amazon Nova Pro (`apac.amazon.nova-pro-v1:0`)

---

## 2. Architecture

### Application Flow
1. **Authentication:** Users register and log in through FastAPI (`/api/auth/*`). Passwords are hashed with Argon2id; login returns a 30-minute Bearer JWT.
2. **Private PDF Ingestion:** Authenticated users upload one or more PDFs. FastAPI validates each PDF, stores it privately in Amazon S3 under `users/{user_id}/documents/{document_id}/{filename}`, and runs a background pipeline (PyMuPDF page extraction → overlapping chunking → Titan V2 embeddings with exponential backoff → `pgvector` indexing in RDS).
3. **Strict-Grounding RAG Chat:** Users select an Amazon Nova model and start a conversation. Questions are embedded with Titan, matched against the user's own `completed` chunks in `pgvector` using cosine distance (`<=>`), filtered by a relevance threshold, and answered by Nova strictly from retrieved context with source filename and page number citations.

### Single-Container Docker Architecture
The root [Dockerfile](Dockerfile) builds a **single production image** containing:
- **Nginx** listening on **port 80**:
  - Serves the compiled React + Vite static bundle (`/usr/share/nginx/html`) with SPA fallback (`try_files $uri $uri/ /index.html`) so client-side routes and browser refreshes work cleanly.
  - Reverse-proxies all `/api/` requests internally to `http://127.0.0.1:8000/api/`.
- **FastAPI / Uvicorn** running internally on `127.0.0.1:8000` as non-root user `appuser`.
- **[docker/entrypoint.sh](docker/entrypoint.sh)** supervises both processes, forwards `SIGTERM`/`SIGINT` cleanly, streams logs to `stdout`/`stderr` (`docker logs`), and exits the container if either process fails.

---

## 3. Project Structure

```text
Chatbot/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   ├── 0001_create_users_table.py
│   │   │   └── 0002_phase2_rag_tables.py
│   │   ├── env.py
│   │   └── script.py.mako
│   ├── app/
│   │   ├── routes/
│   │   │   ├── auth.py
│   │   │   ├── conversations.py
│   │   │   └── documents.py
│   │   ├── services/
│   │   │   ├── bedrock_service.py
│   │   │   ├── document_pipeline.py
│   │   │   ├── pdf_service.py
│   │   │   ├── rag_service.py
│   │   │   └── s3_service.py
│   │   ├── aws.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   └── security.py
│   ├── scripts/
│   │   ├── check_db_connection.py
│   │   ├── run_rds_migration.ps1
│   │   ├── setup_env.py
│   │   └── verify_db_schema.py
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── test_auth.py
│   │   └── test_rag.py
│   ├── alembic.ini
│   ├── pyproject.toml
│   └── requirements.txt
├── docker/
│   ├── entrypoint.sh
│   └── nginx.conf
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── auth/
│   │   │   ├── chat/
│   │   │   └── ui/
│   │   ├── contexts/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── test/
│   │   ├── types/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── vite-env.d.ts
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── vite.config.ts
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
└── README.md
```

---

## 4. Local Development Setup (Windows PowerShell)

### Prerequisites
- Python 3.13+
- Node.js 22+ and npm
- Reachable AWS RDS PostgreSQL instance (`document_chatbot`)

### Backend Setup & Startup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts\setup_env.py
```
Update `backend\.env` with your `DATABASE_URL` and local AWS credentials, then run migrations and start FastAPI:
```powershell
.\.venv\Scripts\python.exe scripts\check_db_connection.py
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe scripts\verify_db_schema.py
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend Setup & Startup
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## 5. Environment Variables

Copy `.env.example` to `backend/.env` for local development or `.env` on EC2. **Never commit `.env` to GitHub** (excluded in `.gitignore` and `.dockerignore`).

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL RDS URL (`postgresql+psycopg://<user>:<pass>@<rds-host>:5432/document_chatbot?sslmode=require`) |
| `DB_SSL_ROOT_CERT` | Optional | Path to AWS RDS CA bundle if using `sslmode=verify-full` |
| `JWT_SECRET_KEY` | Yes | Random secret (32+ chars) for signing/verifying JWTs |
| `JWT_ALGORITHM` | No | Default `HS256` |
| `JWT_EXPIRE_MINUTES` | No | Default `30` |
| `FRONTEND_ORIGIN` | No | Allowed CORS origin (e.g. `http://localhost:5173` or `http://<EC2_PUBLIC_IP>`) |
| `AWS_ACCESS_KEY_ID` | Local only | Leave blank on EC2 to use the EC2 IAM Instance Role |
| `AWS_SECRET_ACCESS_KEY` | Local only | Leave blank on EC2 to use the EC2 IAM Instance Role |
| `AWS_SESSION_TOKEN` | Optional | Only for temporary STS credentials |
| `AWS_REGION` | Yes | `ap-south-1` |
| `S3_BUCKET_NAME` | Yes | `chatbot-bucket-537595753861-ap-south-1-an` |
| `BEDROCK_EMBEDDING_MODEL_ID` | No | `amazon.titan-embed-text-v2:0` |
| `BEDROCK_EMBEDDING_DIMENSIONS` | No | `1024` |
| `BEDROCK_NOVA_MICRO_MODEL_ID` | No | `apac.amazon.nova-micro-v1:0` |
| `BEDROCK_NOVA_LITE_MODEL_ID` | No | `apac.amazon.nova-lite-v1:0` |
| `BEDROCK_NOVA_PRO_MODEL_ID` | No | `apac.amazon.nova-pro-v1:0` |

---

## 6. Docker Deployment

`.env` is **never baked into the Docker image** (`.dockerignore` blocks `.env` and `.env.*`). Configuration is injected at runtime with `--env-file .env`.

### Build the Image
```bash
docker build -t documind-ai:latest .
```

### Run the Container
```bash
docker run -d \
  --name documind-ai \
  --restart unless-stopped \
  -p 80:80 \
  --env-file .env \
  documind-ai:latest
```

### Logs & Troubleshooting
```bash
docker ps
docker logs -f documind-ai
docker inspect --format='{{.State.Health.Status}}' documind-ai
```

---

## 7. AWS EC2 Deployment

1. **Launch & Prepare EC2 (Ubuntu / Amazon Linux 2023):**
   - Attach an **EC2 IAM Instance Role** with least-privilege permissions for S3 (`s3:ListBucket` on `chatbot-bucket-537595753861-ap-south-1-an` with `s3:prefix` `users/*`, and `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `.../users/*`) and Bedrock (`bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream` on Titan Embeddings V2 and the `apac.amazon.nova-*` profiles).
   - Allow inbound **TCP port 80** (HTTP) in the EC2 Security Group.
   - In the **RDS Security Group**, allow inbound **TCP port 5432** from the **EC2 Security Group**.
2. **Clone Repository & Create `.env` on EC2:**
   ```bash
   git clone <your-repo-url>
   cd Chatbot
   cp .env.example .env
   nano .env
   ```
   Fill in `DATABASE_URL`, a strong `JWT_SECRET_KEY`, `FRONTEND_ORIGIN=http://<EC2_PUBLIC_IP>`, `AWS_REGION=ap-south-1`, and `S3_BUCKET_NAME=chatbot-bucket-537595753861-ap-south-1-an`. Leave `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` blank so `boto3` uses the EC2 IAM Role automatically.
3. **Build & Run on EC2:**
   ```bash
   docker build -t documind-ai:latest .
   docker run -d --name documind-ai --restart unless-stopped -p 80:80 --env-file .env documind-ai:latest
   ```
4. **Verify via EC2 Public IP:**
   - **Frontend UI:** Open `http://<EC2_PUBLIC_IP>` in your browser (refreshing `/login`, `/register`, or `/workspace` is handled by Nginx SPA routing).
   - **Backend Health Check:**
     ```bash
     curl http://<EC2_PUBLIC_IP>/api/health
     # Expected: {"status":"ok"}
     ```

---

## 8. API Documentation

When running locally or on EC2, FastAPI serves interactive API documentation through the Nginx `/api/` proxy:
- **Swagger UI:** `http://<EC2_PUBLIC_IP>/api/docs` (or `http://127.0.0.1:8000/api/docs` locally)
- **ReDoc:** `http://<EC2_PUBLIC_IP>/api/redoc`

---

## 9. Security Notes

- Never commit `.env` or paste database passwords, JWT secrets, or AWS keys into source code or chat.
- Never expose backend secrets or AWS credentials via `VITE_*` frontend variables; the frontend uses relative `/api` requests only.
- On EC2, always use an **IAM Instance Role** instead of static `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`.
- Keep AWS RDS private and restrict inbound port `5432` to the EC2 Security Group only.

---

## 10. Running Automated Tests

```powershell
# Backend tests (isolated in-memory SQLite + mocked S3/Bedrock)
cd backend
.\.venv\Scripts\pytest.exe -v

# Frontend tests & production build
cd ..\frontend
npm test
npm run build
```
