# Edu-Ex

Used learning materials, sent where they are needed most.
Team Vident · 10Alytics Global Hackathon 2026 · Education track · SDG 12

**Team:** Amobi David, Taiwo David, Waniko Sebastine
**Live app:** https://edu-exchange-blue.vercel.app

## Problem
Learning need is uneven, and usable materials can sit unused while other learners go without. Edu-Ex is a request-first exchange that prioritises school donations using education data, and records what happens after delivery.

## Features
- Requests and listings, with Impact (school donation) and Local (same-area swap) modes
- Country need score, band and data-confidence flag
- Explainable matching: level and syllabus rules plus character n-gram TF-IDF title similarity
- Pending credits, released when the recipient confirms condition; rejected deliveries are voided
- Learning tracker: class average before and after (no children's names)
- Books reused, fulfilment rate and usable delivery rate

## Data
The four datasets supplied for the hackathon are in `backend/data/`: basic education share, learning-adjusted years of schooling, gender education gap and out-of-school children.

## Method
1. Keep country records only (three-letter codes); remove regional and world totals.
2. Take the latest value per country. Gender figures before 2010 are not used.
3. Percentile-rank no formal education, learning-adjusted years and the gender enrolment gap; average them equally. At least two measures are required.
4. Bands: Critical 66.7 and above (3x), Moderate 33.3 to below 66.7 (2x), Low below 33.3 (1x). No score: 1x.
5. Confidence is Low if a measure is missing or enrolment data is older than 2015.

Out-of-school counts are shown for context but not scored: they are raw numbers and Nigeria is absent.

## Run locally
Needs Python 3.12 or 3.13 and Node 18 or newer. Commands are for Windows; on macOS or Linux use `.venv/bin/python`.

```
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --reload
```
In a second terminal:
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

## Tests
```
cd backend
.venv\Scripts\python -m pip install pytest httpx
.venv\Scripts\python -m pytest
```

## Deployment
**Backend (Render web service)**
- Root directory: `backend`
- Build: `pip install -r requirements.txt`
- Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Environment: `PYTHON_VERSION=3.13.5`, `ALLOWED_ORIGINS=<frontend address, no trailing slash>`

**Frontend (Vercel)**
- Root directory: `frontend`, preset Vite
- Environment: `VITE_API_URL=<backend address, no trailing slash>`

## Limitations
- Need is scored per country, not per school.
- No accounts; school verification is a demo button.
- No shipping, payments or credit redemption.
- Sample schools and donors are fictional.
- Data on the free server can be erased on restart.
- A change in class scores does not prove the books caused it.

## Nigeria need model (proof of concept)

- Data: 2021 Multiple Indicator Cluster Survey (National Bureau of Statistics and UNICEF) completion and net attendance rates for 36 states and the FCT (`backend/app/ng_states.csv`). Borno covers 7 local governments only.
- The 774 local government names (`ng_lgas.json`) come from github.com/temikeezy/nigeria-geojson-data. Each one uses its state's score; there is no local government education data in the model.
- Model: monotonic gradient boosting with exact Shapley explanations. It is trained on synthetic indicator mixes labelled by a rule (the average of the six gaps) and checked against the 37 real states. It is not a validated predictor, and gender is not included.
- Credits: price band (10, 20, 30) x need multiplier (1 + 2 x score / 100, donations only) x condition. The same rule applies in every country; for a Nigerian area the score is the average of the country and state scores. Credits have no cash value and can be spent on listed items.
- Class levels are stored as shared codes (G0 to G12 and university) and shown with local names (`frontend/src/education.ts`).
- Class levels are stored as shared codes (G0 to G12 and university) and shown with local names (`frontend/src/education.ts`).

## Admin code

Set the `ADMIN_CODE` environment variable on the backend (Render: Environment) to require that code before a school can be verified. Without it, verification is open for demos. This is a basic lock, not user security.

## Regional scores

`backend/app/gdl_regions.csv` holds the latest mean years of schooling per region, extracted from the Global Data Lab Subnational Human Development Index (https://globaldatalab.org/shdi/). Follow that site's terms of use and citation. Region scores use this one measure; Nigeria's states use the model above.

