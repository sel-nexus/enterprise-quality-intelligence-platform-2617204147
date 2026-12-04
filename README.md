# EQIP demonstration: application inventory and testing

This is a fictional demo, not a secure enterprise deployment. Applications, test assets, suites, execution history, schedules, releases, and governance procedures are stored in MongoDB through FastAPI; the overview's stored-application count is database-backed. Release reviews and gate waivers persist with their reason and mock reviewer in the release history. The sample recommendation and other scores are fixed illustrative values, not computed policy decisions, and do not change after a review or waiver. External integrations, monitoring and AI are not connected. Schedules are records only: no jobs run and no notifications are sent. Persona preferences remain in browser storage; mock persona controls are presentation only and the API has **no authentication or authorization**. Do not expose it or store real or sensitive data.

## Run locally

Requires Node 20+, Python 3.12 and a running MongoDB. Start MongoDB locally, then in `backend/` copy `.env.example` to `.env`, create a virtual environment, install and run:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In `frontend/`, run `npm install` and `npm run dev`. Vite proxies `/api` to `http://127.0.0.1:8000`; override `VITE_PROXY_TARGET` for another backend. The browser defaults to same-origin requests; `VITE_API_BASE_URL` can be set at build time for a different origin. If used cross-origin, configure `CORS_ORIGINS` on the backend. `MONGODB_URI` selects the Mongo server, `MONGODB_DB` selects the database, and `SEED_ON_STARTUP` controls idempotent fictional seed records. API documentation is at `/docs` on the backend. API failures show an error; application inventory and testing records never fall back to local data. Testing lists and application-linked details show at most the first 100 records per collection; filters and derived counts apply to those loaded records. The API supports bounded pages and relationship filters.

## Compose and deployment

Run `docker compose up --build -d` and open `http://localhost:8081`. The `proxy` service routes `/api/` to `backend` and other paths to `frontend`; `backend` connects to `mongo` by service name. The `eqip_mongo` volume retains data between restarts. Port 8080 serves the SPA alone and is not the full-stack entry point. To stop without deleting data, use `docker compose down`.

For deployment, host the SPA and FastAPI separately and configure a same-origin reverse proxy/load balancer to send `/api/*` to FastAPI and other paths to the SPA, preserving the path and SPA deep-link fallback. The existing standalone Vercel/NGINX frontend configuration alone does not route API traffic and is not a complete full-stack deployment. Configure a MongoDB URI and database for the backend (for example a properly secured Atlas instance), and secure the system before any real use. No real integrations or identity services are implemented.

## Verify

With a real local MongoDB running, from `backend/` run `PYTHONPATH=. "$HOME/venvs/eqip/bin/python" -m pytest -q tests/test_applications.py tests/test_testing.py tests/test_testing_service.py` after installing requirements in that fresh environment. Tests create and remove a uniquely named test database; override `TEST_MONGODB_URI` if needed. From `frontend/` run `npm test` and `npm run build`. Playwright specs are in `frontend/e2e`; they require running frontend and backend services and a real MongoDB. Inventory filters apply to the current 50-record page; totals are database-wide.

For release and governance tests run `PYTHONPATH=. "$HOME/venvs/eqip/bin/python" -m pytest -q tests/test_quality.py tests/test_quality_service.py` from `backend/`. The quality API exposes bounded `/api/v1/quality/releases` and `/api/v1/quality/procedures` pages and detail routes, with review and gate-waiver POST actions under a release. The frontend shows the first 100 records per collection; filters apply to that loaded page. Decisions are demonstration records, not authorization or compliance certification.

Demand intake, triage, approvals and capacity snapshots are MongoDB-backed. `GET/POST /api/v1/demand`, `GET /api/v1/demand/{id}`, `POST /api/v1/demand/{id}/triage`, `POST /api/v1/demand/{id}/approval`, and `GET /api/v1/demand/capacity` are unauthenticated demo endpoints. Lists use limit 1–100 and zero-based offset. The UI loads the first 100 records of each collection; its counts, filters and scenario apply only to that loaded subset. Seeded monthly capacity snapshots are illustrative and independent of subsequent approvals; their confidence bounds and risk recommendations are not AI predictions. Workday and Fieldglass are not connected. What-if adjustments are not saved. No actual attachments are uploaded; the intake stores text references. UI persona restrictions are not server authorization.

Run demand tests from `backend/` using `PYTHONPATH=. "$HOME/venvs/eqip/bin/python" -m pytest -q tests/test_demand.py tests/test_demand_service.py`. The tests use isolated, automatically removed real MongoDB databases.

## Workforce and platform

The `/api/v1/platform/{kind}` and `/api/v1/platform/{kind}/{id}` demo endpoints expose bounded pages (1–100, zero-based offset) of agents, activity, reviews, policies, graph nodes and edges, test data, integrations, users, and insights. `POST /api/v1/platform/reviews/{id}/decision` records one mock decision with an atomic audit entry. Decisions validate related agent and application records; missing records return 404 and decided reviews return 409. Seed data uses insert-only upserts and survives restarts. The UI loads at most 100 per collection, so counts and searches reflect loaded records. Agent statuses, accuracy, graph relationships, integration statuses, sync times and insights are fictional: no agents run, no AI is invoked, and no integrations connect. Profile/persona preferences are local; mock UI permissions do not secure the API. No real identity, access control, or external messages exist.

Run platform tests from `backend/` using `PYTHONPATH=. "$HOME/venvs/eqip/bin/python" -m pytest -q tests/test_platform.py tests/test_platform_service.py` with a real local MongoDB. Tests create and remove uniquely named databases.
