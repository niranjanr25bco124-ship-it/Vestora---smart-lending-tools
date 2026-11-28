"""
app.py - the web server for Vestora (built with FastAPI).

Job of this file:
  1. Receive the numbers typed in the website forms.
  2. Pass them to logic.py, which does the calculations.
  3. Send the answer back to the website.
  4. Show the website pages from the "frontend" folder.
"""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import logic

app = FastAPI(title="Vestora")

# The "frontend" folder sits next to the "backend" folder
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


# ---------------------------------------------------------------------------
# What each form is allowed to send. FastAPI checks these automatically and
# replies with an error if a number is missing or out of range.
# ---------------------------------------------------------------------------

class EligibilityIn(BaseModel):
    age: int = Field(ge=18, le=80)
    employment: str                          # "salaried" or "self-employed"
    monthly_income: float = Field(gt=0)
    existing_emi: float = Field(ge=0)
    credit_score: int = Field(ge=300, le=900)
    loan_amount: float = Field(gt=0)
    tenure_months: int = Field(ge=1, le=360)
    interest_rate: float = Field(ge=0, le=40)


class EmiIn(BaseModel):
    loan_amount: float = Field(gt=0)
    interest_rate: float = Field(ge=0, le=40)
    tenure_months: int = Field(ge=1, le=360)
    extra_monthly: float = Field(ge=0)


class RiskIn(BaseModel):
    credit_score: int = Field(ge=300, le=900)
    monthly_income: float = Field(gt=0)
    existing_emi: float = Field(ge=0)
    loan_amount: float = Field(gt=0)
    tenure_months: int = Field(ge=1, le=360)
    missed_payments: int = Field(ge=0, le=50)
    job_years: float = Field(ge=0, le=60)
    interest_rate: float = Field(ge=0, le=40)


class RecommendIn(BaseModel):
    purpose: str                             # home, education, vehicle, ...
    loan_amount: float = Field(gt=0)
    tenure_months: int = Field(ge=1, le=360)
    monthly_income: float = Field(gt=0)
    existing_emi: float = Field(ge=0)
    credit_score: int = Field(ge=300, le=900)


# ---------------------------------------------------------------------------
# The 4 API routes (one per module). The website calls these with fetch().
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    """Open http://127.0.0.1:8000/api/health to check the server is alive."""
    return {"status": "ok"}


@app.post("/api/eligibility")
def eligibility(data: EligibilityIn):
    if data.employment not in ("salaried", "self-employed"):
        raise HTTPException(status_code=400,
                            detail="Employment type must be salaried or self-employed.")
    return logic.check_eligibility(
        data.age, data.employment, data.monthly_income, data.existing_emi,
        data.credit_score, data.loan_amount, data.tenure_months, data.interest_rate)


@app.post("/api/emi")
def emi(data: EmiIn):
    return logic.plan_repayment(
        data.loan_amount, data.interest_rate, data.tenure_months, data.extra_monthly)


@app.post("/api/risk")
def risk(data: RiskIn):
    return logic.analyse_risk(
        data.credit_score, data.monthly_income, data.existing_emi, data.loan_amount,
        data.tenure_months, data.missed_payments, data.job_years, data.interest_rate)


@app.post("/api/recommend")
def recommend(data: RecommendIn):
    allowed = ("home", "education", "vehicle", "personal", "business", "other")
    if data.purpose not in allowed:
        raise HTTPException(status_code=400, detail="Please choose a loan purpose from the list.")
    return logic.recommend_loans(
        data.purpose, data.loan_amount, data.tenure_months,
        data.monthly_income, data.existing_emi, data.credit_score)


# ---------------------------------------------------------------------------
# Show the website. This must stay LAST so it does not block the /api routes.
# ---------------------------------------------------------------------------
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
