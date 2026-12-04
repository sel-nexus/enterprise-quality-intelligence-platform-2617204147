# EQIP demonstration: application inventory slice

This is a fictional demo, not a secure enterprise deployment. Application inventory is stored in MongoDB through FastAPI; the overview's stored-application count is database-backed. Other dashboard metrics, linked test assets, executions, schedules, personas and external integrations remain simulated. Test/scheduling examples and preferences remain in browser storage and are not synchronized with application edits. Mock persona controls are presentation only: the API has **no authentication or authorization**. Do not expose it or store real or sensitive data.

## Run locally

Requires Node 20+, Python 3.12 and a running MongoDB. Start MongoDB locally, then in `backend/` copy `.env.example` to `.env`, create a virtual environment, install and run:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In `frontend/`, run `npm install` and `npm run dev`. Vite proxies `/api` to `http://127.0.0.1:8000`; override `VITE_PROXY_TARGET` for another backend. The browser defaults to same-origin requests; `VITE_API_BASE_URL` can be set at build time for a different origin. If used cross-origin, configure `CORS_ORIGINS` on the backend. `MONGODB_URI` selects the Mongo server, `MONGODB_DB` selects the database, and `SEED_ON_STARTUP` controls idempotent fictional seed records. API documentation is at `/docs` on the backend. Storage failures show an error; application inventory never falls back to local data.

## Compose and deployment

Run `docker compose up --build -d` and open `http://localhost:8081`. The `proxy` service routes `/api/` to `backend` and other paths to `frontend`; `backend` connects to `mongo` by service name. The `eqip_mongo` volume retains data between restarts. Port 8080 serves the SPA alone and is not the full-stack entry point. To stop without deleting data, use `docker compose down`.

For deployment, host the SPA and FastAPI separately and configure a same-origin reverse proxy/load balancer to send `/api/*` to FastAPI and other paths to the SPA, preserving the path and SPA deep-link fallback. The existing standalone Vercel/NGINX frontend configuration alone does not route API traffic and is not a complete full-stack deployment. Configure a MongoDB URI and database for the backend (for example a properly secured Atlas instance), and secure the system before any real use. No real integrations or identity services are implemented.

## Verify

With a real local MongoDB running, from `backend/` run `PYTHONPATH=. "$HOME/venvs/eqip/bin/python" -m pytest -q tests/test_applications.py` after installing requirements in that fresh environment. Tests create and remove a uniquely named test database; override `TEST_MONGODB_URI` if needed. From `frontend/` run `npm test` and `npm run build`. Playwright specs are in `frontend/e2e`; they require running frontend and backend services and a real MongoDB. Inventory filters apply to the current 50-record page; totals are database-wide.
