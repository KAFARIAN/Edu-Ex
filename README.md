# Edu-Ex

**Used learning materials, sent where they are needed most.**

Edu-Ex is a request-first platform for reusing and exchanging educational materials. It connects people and organisations with available books and learning resources to learners and schools that need them. Its Impact mode prioritises school requests using education indicators, while Local mode supports exchanges within the same area.

**Team:** Team Vident — Amobi David, Taiwo David, Waniko Sebastine  
**Programme:** 10Alytics Global Hackathon 2026 · Education Track · SDG 12  
**Live application:** https://edu-exchange-blue.vercel.app

---

## Contents

- [The problem](#the-problem)
- [What Edu-Ex does](#what-edu-ex-does)
- [Main features](#main-features)
- [Technology stack](#technology-stack)
- [How the platform works](#how-the-platform-works)
- [Education need scoring](#education-need-scoring)
- [Nigeria state-level proof of concept](#nigeria-state-level-proof-of-concept)
- [Learning impact tracker](#learning-impact-tracker)
- [Project structure](#project-structure)
- [Requirements](#requirements)
- [Run locally](#run-locally)
- [Configuration](#configuration)
- [API documentation](#api-documentation)
- [Tests](#tests)
- [Deployment](#deployment)
- [Limitations and important notes](#limitations-and-important-notes)
- [Data sources and acknowledgements](#data-sources-and-acknowledgements)
- [Future development](#future-development)

## The problem

Usable textbooks and other learning materials can remain unused in one place while learners and schools elsewhere lack the resources they need. At the same time, education needs differ between countries and regions, making it difficult to decide where donated materials may have the greatest potential impact.

Edu-Ex addresses this challenge with a request-first exchange workflow. It uses available education indicators to help prioritise school donations, provides matching explanations, and records whether delivered materials were received in usable condition.

## What Edu-Ex does

Edu-Ex brings together:

1. **Requests** from schools and other users for learning materials.
2. **Listings** from donors who have materials available.
3. **Matching** based on education level, syllabus, title similarity, condition and location/mode rules.
4. **Impact prioritisation** using an exploratory education-need score.
5. **Delivery confirmation** so credits are released only after the recipient confirms the condition of the materials.
6. **Learning progress records** that can compare class averages before and after an accepted school delivery.

## Main features

- **Impact and Local exchange modes:** Impact supports school-focused donations; Local supports same-area exchanges.
- **Education need information:** country scores, priority bands, data-confidence labels and explanatory information.
- **Nigeria state information:** state-level education need estimates and a list of local government areas mapped to their state scores.
- **Regional information:** regional mean-years-of-schooling data where available.
- **Explainable matching:** checks education level and syllabus and uses character n-gram TF-IDF title similarity to compare requests with listings.
- **Donations and deliveries:** tracks requests, listings, quantities, delivery status and recipient confirmation.
- **Credit wallet and shop:** awards platform credits for eligible exchanges and allows credits to be used for listed items.
- **Learning tracker:** stores class averages and learner counts before and after eligible school deliveries. It does not store children's names.
- **Impact statistics:** reports books reused, fulfilment rate, usable delivery rate, critical-need books, and pending/released credits.
- **Education data views:** country comparisons, priority information, clusters, forecasts and generated insights.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite |
| UI and charts | CSS, Lucide React, Recharts |
| Backend API | Python, FastAPI, Uvicorn, Pydantic |
| Data processing | Pandas, NumPy |
| Machine learning / analysis | scikit-learn |
| Exchange and learning data | SQLite |
| Tests | pytest, HTTPX |
| Frontend hosting | Vercel (configured live application) |
| Backend deployment guidance | Render |

## How the platform works

### 1. A requester submits a request

A request records the requester, country, area, learning-material title, education level, syllabus, quantity, category, price band and exchange mode. Impact requests require school verification before a delivery can be sent. Local requests are marked verified automatically by the current prototype.

### 2. A donor lists available materials

A listing records the donor, location, title, education level, syllabus, edition year, condition, quantity, category and price band.

### 3. Edu-Ex finds possible matches

The matching process checks the shared education-level code and syllabus, then calculates title similarity using character n-gram TF-IDF and cosine similarity. Local requests also require the same area. The API returns matching explanations and estimated credits.

### 4. Materials are sent and confirmed

A delivery is created against a request and listing. The recipient confirms whether the materials arrived and their received condition. Credits are released for accepted deliveries. If materials are reported as not usable, the delivery is disputed, its credits are voided, and the requested quantity is restored.

### 5. Learning progress can be recorded

For an accepted Impact delivery, a class baseline average and learner count can be recorded. After the delivery is confirmed, a follow-up class average and learner count can be added once.

## Education need scoring

The country-level priority index is an exploratory, relative score built from available education indicators. It is not a validated measure of educational need and should not be treated as an official ranking.

The current implementation:

1. Reads the four CSV datasets in `backend/data/`.
2. Keeps ISO-3 country records and excludes regional and global aggregate rows from the country profile calculations.
3. Uses the latest available observation per country for the basic education, learning-adjusted-years and out-of-school datasets. Gender indicators use the latest non-null observations from 2010 onward.
4. Converts three dimensions into percentile-based risk measures: share of the population with no formal education, learning-adjusted years of schooling, and the average absolute primary/secondary enrolment difference between females and males.
5. Averages the available dimensions with equal weights. At least two dimensions must be available for a country to receive a priority index.
6. Assigns the API priority bands: **High** (66.7 or above), **Moderate** (33.3 to below 66.7), **Lower** (below 33.3), or **Insufficient data** when a score cannot be calculated.
7. Marks data confidence as High only when all three dimensions are available and the relevant primary and secondary enrolment observations are not older than 2015. Otherwise, confidence is Low.

Out-of-school children figures are displayed for context but are not included in the composite score. They are absolute counts rather than population-adjusted rates, and the supplied dataset does not contain a Nigeria observation.

## Nigeria state-level proof of concept

The repository includes a separate Nigeria state-level model:

- State data in `backend/app/ng_states.csv` is based on 2021 Multiple Indicator Cluster Survey completion and net attendance rates for the 36 states and the Federal Capital Territory, sourced from the National Bureau of Statistics (NBS) and UNICEF.
- The model in `backend/app/need_model.py` uses monotonic gradient boosting and Shapley explanations.
- It is trained using synthetic indicator combinations labelled by a rule based on the average of six gaps, then checked against the 37 real state records.
- Borno's source coverage includes seven local government areas only.
- The 774 local government names in `backend/app/ng_lgas.json` are mapped to their state's score. The model does **not** contain separate education measurements or scores derived from data for every LGA.
- Gender is not included in this Nigeria model.

This is a proof of concept, not a validated predictive model. The state and local-area outputs should be interpreted with that limitation in mind.

## Learning impact tracker

The learning tracker is designed to record class-level measurements for eligible school deliveries:

- Baseline: class average (0–100) and learner count.
- Follow-up: class average (0–100) and learner count.
- The API calculates the difference between the two averages.
- A follow-up can only be recorded after the delivery has been accepted/released, and only once.
- Children's names are not collected by this tracker.

A change in class average does not establish that the donated materials caused the change. Other factors may influence learning outcomes.

## Project structure

```text
Edu-Ex-main/
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI application and education-data endpoints
│   │   ├── exchange.py             # Requests, listings, matching, deliveries and wallet
│   │   ├── learning.py             # Class-level learning tracker
│   │   ├── need_model.py           # Nigeria state-level proof-of-concept model
│   │   ├── regions.py              # Regional education data helpers
│   │   ├── ng_states.csv           # Nigeria state-level source data
│   │   ├── ng_lgas.json            # Local government names mapped to states
│   │   └── gdl_regions.csv         # Regional mean-years-of-schooling data
│   ├── data/                       # Education datasets used by the country profiles
│   ├── tests/                      # Backend tests
│   └── requirements.txt
└── frontend/
    ├── src/                        # React and TypeScript application
    ├── public/                     # Static assets
    ├── package.json
    └── vite.config.ts
```

## Requirements

- Python **3.12 or 3.13**
- Node.js **18 or newer**
- npm
- Git (optional, for cloning the repository)

## Run locally

### 1. Get the source code

```bash
git clone https://github.com/KAFARIAN/Edu-Ex.git
cd Edu-Ex
```

Alternatively, download the repository ZIP from GitHub and extract it.

### 2. Set up and start the backend

From the project root:

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

**Windows PowerShell**

```powershell
.venv\Scripts\Activate.ps1
```

**Windows Command Prompt**

```bat
.venv\Scripts\activate.bat
```

**macOS / Linux**

```bash
source .venv/bin/activate
```

Install the backend dependencies and start the API:

```bash
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

The API will be available at `http://127.0.0.1:8000`.

### 3. Set up and start the frontend

Open a second terminal at the project root:

```bash
cd frontend
npm install
npm run dev
```

Open the local frontend address printed by Vite, normally:

```text
http://localhost:5173
```

The frontend uses `http://127.0.0.1:8000` as its default API address when `VITE_API_URL` is not set.

## Configuration

### Frontend

| Variable | Purpose | Default |
|---|---|---|
| `VITE_API_URL` | Base URL of the deployed backend API (without a trailing slash) | `http://127.0.0.1:8000` |

Example:

```env
VITE_API_URL=https://your-backend.example.com
```

### Backend

| Variable | Purpose | Default |
|---|---|---|
| `ALLOWED_ORIGINS` | Comma-separated list of frontend origins allowed by CORS | `http://localhost:5173,http://127.0.0.1:5173` |
| `ADMIN_CODE` | Optional code required by the school-verification endpoint | Unset (verification is open for demos) |
| `EXCHANGE_DB` | Optional path to the SQLite database file | `backend/exchange.db` |

Example backend configuration:

```env
ALLOWED_ORIGINS=https://your-frontend.example.com
ADMIN_CODE=replace-with-a-long-random-value
EXCHANGE_DB=/path/to/persistent-storage/exchange.db
```

Do not commit private environment values or real administrative codes to the repository. `ADMIN_CODE` is only a basic gate for the demo verification endpoint; it is not a user authentication or authorisation system.

## API documentation

When the backend is running, FastAPI provides interactive API documentation at:

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

### Main endpoint groups

The following routes are implemented in the current backend. Exchange routes are prefixed with `/api/exchange`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` | API name, version and docs path |
| GET | `/api/health` | Health check and dataset information |
| GET | `/api/overview` | Overall education-data summary |
| GET | `/api/countries` | Search/filter country profiles |
| GET | `/api/countries/{entity}` | Get one country profile |
| GET | `/api/priorities` | Highest-scoring country profiles |
| GET | `/api/clusters` | Cluster entities with complete indicator data |
| GET | `/api/forecast/{entity}` | Exploratory indicator trend forecast |
| GET | `/api/insights` | Generated data insights and caveats |
| GET | `/api/exchange/need/{country}` | Need score and credit-rate information for a country/area |
| GET | `/api/exchange/nigeria/states` | Nigeria state-level scores |
| GET | `/api/exchange/nigeria/places` | Nigeria local-government place list and mapped information |
| GET | `/api/exchange/regions` | Regional data coverage |
| GET | `/api/exchange/regions/{country}` | Regional information for a country |
| GET/POST | `/api/exchange/requests` | List or create requests |
| GET | `/api/exchange/listings`* | Listings are created through the POST route; available items are exposed through `/api/exchange/shop` |
| POST | `/api/exchange/listings` | Create a donor listing |
| GET | `/api/exchange/requests/{request_id}/matches` | Find and explain possible listing matches |
| POST | `/api/exchange/deliveries` | Create a delivery |
| GET | `/api/exchange/deliveries` | List deliveries |
| POST | `/api/exchange/deliveries/{delivery_id}/confirm` | Confirm received condition |
| GET | `/api/exchange/wallet/{user}` | Get a user's credit wallet and orders |
| GET | `/api/exchange/shop` | List available items in the credit shop |
| POST | `/api/exchange/orders` | Place a credit order |
| POST | `/api/exchange/orders/{order_id}/confirm` | Confirm or cancel an order |
| GET | `/api/exchange/stats` | Exchange and delivery statistics |
| GET | `/api/exchange/mine?name={name}` | Get requests and listings associated with a name |
| GET | `/api/exchange/admin` | Check whether verification is locked by an admin code |
| POST | `/api/exchange/requests/{request_id}/verify` | Verify a school request (demo/admin-code gate) |
| GET | `/api/learning` | List learning tracker records |
| POST | `/api/learning/{delivery_id}/baseline` | Record a baseline class average |
| POST | `/api/learning/{delivery_id}/followup` | Record a follow-up class average |

`*` There is no standalone GET `/api/exchange/listings` route in the current implementation; available listings are returned by `/api/exchange/shop` and matching endpoints.

For exact request and response schemas, use the interactive Swagger documentation. The API currently identifies users by supplied names in several workflows; this should not be mistaken for secure account-based identity.

## Tests

Backend tests are located in `backend/tests/`.

From the project root:

```bash
cd backend
python -m pip install pytest httpx
python -m pytest
```

To build the frontend:

```bash
cd frontend
npm install
npm run build
```

## Deployment

The live frontend is currently hosted at the Vercel URL listed above. The repository's deployment configuration is intended for a Vercel frontend and a Render backend.

### Backend — Render

Create a Python web service with:

- **Root directory:** `backend`
- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Environment:** set `PYTHON_VERSION` to a supported Python 3.13 release and configure `ALLOWED_ORIGINS` with the frontend origin (no trailing slash).
- **Persistent storage:** configure a persistent disk and set `EXCHANGE_DB` to a file path on that disk if exchange records must survive service restarts/redeployments.

### Frontend — Vercel

Create a Vercel project with:

- **Root directory:** `frontend`
- **Framework preset:** Vite
- **Environment variable:** `VITE_API_URL` set to the backend base URL, without a trailing slash.

Redeploy the frontend after changing its environment variables.

## Limitations and important notes

Edu-Ex is an evolving prototype. The current repository has the following limitations:

- **No full account system:** there is no complete user registration, login, session management or role-based access control. Some workflows identify users by a supplied name.
- **School verification is basic:** `ADMIN_CODE` can protect the verification endpoint, but it is not a complete school identity-verification process or user security system.
- **No payment integration:** credits are internal prototype points, not cash, and there is no Paystack or other payment gateway integration in this version.
- **No shipping integration:** delivery status is recorded by the application; physical logistics are not arranged by the platform.
- **No credit cash-out:** credits cannot be redeemed for money.
- **Demonstration records:** sample schools, donors and other seeded records are fictional/demo data.
- **Persistence depends on hosting:** SQLite data may be lost if the deployment uses an ephemeral filesystem or the database file is not stored on persistent storage.
- **Country scores are not school scores:** the global priority index is calculated at country level, not for individual schools.
- **Nigeria LGA data is inherited from state estimates:** local government names are mapped to state-level values; they are not individual LGA education measurements.
- **Models are exploratory:** the country index, Nigeria state model, clustering and forecasts are not validated tools for official policy decisions.
- **Learning changes are not causal proof:** a difference between baseline and follow-up class averages does not prove that the donated materials caused the change.

## Data sources and acknowledgements

The country-level education profiles use the four datasets supplied in `backend/data/`:

- Basic education share.
- Gender education gap.
- Learning-adjusted years of schooling.
- Out-of-school children.

The Nigeria state-level proof of concept uses 2021 Multiple Indicator Cluster Survey data attributed in the project to the National Bureau of Statistics (NBS) and UNICEF.

The local-government name list in `backend/app/ng_lgas.json` is derived from [nigeria-geojson-data](https://github.com/temikeezy/nigeria-geojson-data).

Regional mean-years-of-schooling data in `backend/app/gdl_regions.csv` is extracted from the [Global Data Lab Subnational Human Development Index](https://globaldatalab.org/shdi/). Users of that data should follow the source website's terms of use and citation requirements.

Please consult the original dataset documentation and licences before redistributing or using the data for purposes beyond this project.

## Future development

Potential areas for future development include:

- Secure user accounts, authentication and role-based permissions.
- A stronger school verification and administrative workflow.
- Payment integration, if real-money transactions are introduced.
- Persistent production database infrastructure and backups.
- Real delivery/logistics integrations and status updates.
- More granular, independently validated education data for states, local governments and schools.
- Model evaluation, monitoring and documented uncertainty measures.
- Additional accessibility, security and performance testing.

---

**Edu-Ex — making educational resources go further through reuse, exchange and data-informed prioritisation.**
