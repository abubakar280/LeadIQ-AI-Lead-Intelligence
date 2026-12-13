# LeadIQ — AI-Powered Lead Intelligence, Conversion Prediction & Customer Reactivation Platform

**Tagline:** Predict. Prioritise. Convert. Reactivate.

## 1. Problem Statement & Project Objectives

Sales and customer operations teams struggle to prioritise thousands of incoming leads and detect early disengagement before promising accounts go cold. **LeadIQ** delivers an end-to-end, full-stack CRM intelligence platform that:

1. Predicts customer conversion probabilities using genuinely trained machine learning classifiers (**Random Forest** and **Logistic Regression**).
2. Automatically prioritises leads into configurable **Hot (75–100%)**, **Warm (40–74%)**, and **Cold (0–39%)** tiers.
3. Detects **Active**, **At Risk**, **Dormant**, and **Disengaged** customers while explicitly separating **Incomplete Interaction Histories**.
4. Generates contextual, personalised reactivation strategies and draft WhatsApp/Email messages via **Google Gemini API** (server-side only).
5. Explains predictions transparently (exact linear log-odds for Logistic Regression; global permutation importance and local perturbation sensitivity for Random Forest).
6. Dynamically recalculates engineered features and ML probabilities as customer interactions change.

## 2. System Architecture & Technology Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide React
- **Backend:** Node.js (`v22.23.5`), Express.js REST API (`server.ts`)
- **Database:** Embedded SQLite via Node built-in `node:sqlite` (`data/leadiq.db`)
- **Machine Learning:**
  - `ml-random-forest` (`RandomForestClassifier` with training-split-only balanced subbagging and Platt calibration)
  - Custom L2-regularized `LogisticRegressionClassifier` trained via Adam with inverse-frequency class-weighted binary cross-entropy + Platt scaling
- **Generative AI:** `@google/genai` (`gemini-4-hydrogen`) invoked strictly on the server (`server/geminiService.ts`)

## 3. End-to-End Methodology

1. **Synthetic Dataset Generation (`src/ml/datasetGenerator.ts`):** Generates 5,500+ unique synthetic customer records and multi-event interaction histories with realistic behavioural archetypes, noisy conversion outcomes (~25% class imbalance), and intentional missing-data subsets.
2. **Data Cleaning & Feature Engineering (`src/ml/cleaningAndFeatures.ts`):** Deduplicates IDs, validates numeric/date bounds, detects incomplete histories, and computes 12 derived features (`message_response_rate`, `call_engagement_score`, `customer_engagement_score`, `follow_up_success_rate`, `average_response_speed`, `customer_activity_score`, `total_interaction_count`, `days_since_last_interaction`, `recent_engagement_trend`, `enquiry_interest_score`, `communication_consistency`, `customer_inactivity_risk`) with zero-denominator guards and zero future leakage.
3. **Model Training & Calibration (`src/ml/mlEngine.ts`):** Performs stratified 65% Train / 15% Calibration / 20% Test splitting before any resampling or scaling. Fits imputation medians, 1st–99th percentile Winsorization, and StandardScaler strictly on training folds. Fits Platt calibration (`sigmoid(a * logit(p) + b)`) on the calibration fold.
4. **Evaluation (`src/ml/evaluation.ts`):** Computes held-out Accuracy, Precision, Recall, F1-score, ROC-AUC, PR-AUC, Brier Score (Raw vs Calibrated), Expected Calibration Error, Confusion Matrices, False Positive/Negative cases, and Enquiry Category Fairness Audits.
5. **Dynamic Simulation & Live Updates:** Logging new customer interactions or running the 5-event disengagement simulation on `CUST-1024` mutates interaction telemetry, recomputes engineered features, and re-runs the trained ML models.

## 4. API Endpoints

- `GET /api/health` — Application & Gemini configuration status
- `GET /api/dashboard` — Dynamic KPIs & 7 chart datasets (supports date & category filters)
- `GET /api/customers` — Paginated, searchable, sortable customer list
- `GET /api/customers/:id` — Full profile, timeline, explanation & logs
- `POST /api/predict` — Live prediction calculator endpoint
- `POST /api/customers/:id/interactions` — Log interaction & recalculate ML prediction
- `POST /api/customers/:id/recalculate` — Refresh single customer prediction
- `GET /api/models/evaluation` — Held-out evaluation metrics & curves
- `POST /api/models/train` — Retrain Random Forest & Logistic Regression
- `GET /api/dormant-customers` — Dormant/disengaged & incomplete-history queue
- `POST /api/reactivation/generate` — Server-side Gemini reactivation strategy
- `POST /api/simulation/disengagement` — 5-event dynamic simulation (`CUST-1024`)
- `POST /api/data/upload` — Schema-validated CSV preview & confirmed import
- `GET /api/data/export` — CSV export (full or filtered)

## 5. Fairness, Data Leakage Prevention & Known Limitations

- **Incomplete Data:** Missing timestamps or channel metrics are flagged as `INCOMPLETE_HISTORY` / `UNKNOWN` rather than treated as zero interest.
- **No Sensitive Attributes:** Religion, race, ethnicity, and political traits are excluded from the schema and models.
- **No Target/Future Leakage:** PII and `conversion_status` are excluded from feature vectors; splitting happens prior to resampling/scaling; recent trends exclude future-dated events.
- **Limitations:** Synthetic datasets demonstrate pipeline methodology and do not establish real-world conversion accuracy. Predictions are probabilistic estimates requiring human review.

## 6. Installation & Running Locally

```bash
npm install
# Configure GEMINI_API_KEY in environment or .env
npm run dev
```

For production build:

```bash
npm run build
npm start
```
