"""
logic.py - all the money calculations for Vestora.

This file has plain Python only (no web code), so it is easy to read,
test and explain in the viva.

The "AI" in the 4 modules is rule-based scoring: every rule and every weight
is written below, so you can explain exactly why an answer came out the way
it did. (It is not machine learning.)
"""

# Banks usually allow at most 50% of monthly income to go to EMIs.
# This ratio is called FOIR (Fixed Obligation to Income Ratio).
MAX_FOIR = 0.50


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def inr(amount):
    """Write a number as rupees in Indian style: 800000 -> Rs 8,00,000."""
    digits = str(int(round(amount)))
    if len(digits) <= 3:
        return "₹" + digits
    last3, rest = digits[-3:], digits[:-3]
    groups = []
    while len(rest) > 2:
        groups.insert(0, rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.insert(0, rest)
    return "₹" + ",".join(groups + [last3])


def clamp(value, low=0.0, high=1.0):
    """Keep a number between low and high."""
    return max(low, min(high, value))


def calculate_emi(principal, annual_rate, months):
    """
    Monthly EMI formula:  EMI = P * r * (1+r)^n / ((1+r)^n - 1)
    P = loan amount, r = monthly interest rate, n = number of months.
    """
    r = annual_rate / 12 / 100
    if r == 0:                      # a loan with no interest
        return principal / months
    growth = (1 + r) ** months
    return principal * r * growth / (growth - 1)


def max_loan_for_emi(emi, annual_rate, months):
    """The reverse of the EMI formula: the biggest loan a given EMI can repay."""
    r = annual_rate / 12 / 100
    if r == 0:
        return emi * months
    return emi * (1 - (1 + r) ** -months) / r


# ---------------------------------------------------------------------------
# Module 1: Smart Loan Eligibility Checker
# ---------------------------------------------------------------------------

def _check(name, passed, detail):
    return {"name": name, "passed": bool(passed), "detail": detail}


def check_eligibility(age, employment, monthly_income, existing_emi,
                      credit_score, loan_amount, tenure_months, interest_rate):
    """Run 5 simple lender rules and say if the person is likely eligible."""
    new_emi = calculate_emi(loan_amount, interest_rate, tenure_months)
    foir = (existing_emi + new_emi) / monthly_income
    age_at_end = age + tenure_months / 12
    min_income = 15000 if employment == "salaried" else 20000
    years_text = f"{tenure_months / 12:g} years"

    checks = [
        _check("Age", 21 <= age <= 60,
               f"You are {age}. Lenders accept ages 21 to 60."),
        _check("Age when the loan ends", age_at_end <= 65,
               f"You will be about {age_at_end:.0f} when the loan ends. The limit is 65."),
        _check("Credit score", credit_score >= 650,
               f"Your score is {credit_score}. The minimum is 650."),
        _check("Minimum income", monthly_income >= min_income,
               f"Your income is {inr(monthly_income)} a month. "
               f"The minimum for {employment} applicants is {inr(min_income)}."),
        _check("EMI burden", foir <= MAX_FOIR,
               f"All your EMIs would take {foir * 100:.0f}% of your income. The limit is 50%."),
    ]
    eligible = all(c["passed"] for c in checks)

    # The most this person could borrow while keeping EMIs within 50% of income
    affordable_emi = max(0, MAX_FOIR * monthly_income - existing_emi)
    max_loan = max_loan_for_emi(affordable_emi, interest_rate, tenure_months)

    if eligible:
        summary = (f"Your profile passes all {len(checks)} checks for a loan of "
                   f"{inr(loan_amount)} over {years_text}.")
    else:
        failed = ", ".join(c["name"] for c in checks if not c["passed"])
        summary = f"Your profile does not pass these checks: {failed}."
        if foir > MAX_FOIR:
            summary += (f" For a loan over {years_text}, try {inr(max_loan)} or less, "
                        "or choose a longer period.")

    return {
        "eligible": eligible,
        "summary": summary,
        "new_emi": round(new_emi),
        "foir_percent": round(foir * 100, 1),
        "max_loan": round(max_loan),
        "checks": checks,
    }


# ---------------------------------------------------------------------------
# Module 2: AI EMI & Repayment Planner
# ---------------------------------------------------------------------------

def _run_schedule(loan_amount, annual_rate, emi, extra_monthly):
    """
    Go month by month: pay interest first, the rest of the payment reduces
    the loan. Returns one row per month: (month, interest, principal, balance).
    """
    r = annual_rate / 12 / 100
    balance = loan_amount
    rows = []
    month = 0
    while balance > 0.005 and month < 1200:      # 1200 = safety stop
        month += 1
        interest = balance * r
        principal_paid = min(balance, emi + extra_monthly - interest)
        balance -= principal_paid
        rows.append((month, interest, principal_paid, balance))
    return rows


def plan_repayment(loan_amount, interest_rate, tenure_months, extra_monthly=0):
    """EMI, total interest, year-by-year table, and the effect of extra payments."""
    emi = calculate_emi(loan_amount, interest_rate, tenure_months)

    normal = _run_schedule(loan_amount, interest_rate, emi, 0)
    plan = _run_schedule(loan_amount, interest_rate, emi, extra_monthly)

    normal_interest = sum(row[1] for row in normal)
    total_interest = sum(row[1] for row in plan)
    total_payment = loan_amount + total_interest

    # Group the months into years for the table
    yearly = []
    for year_no in range(1, (len(plan) - 1) // 12 + 2):
        rows = plan[(year_no - 1) * 12: year_no * 12]
        if not rows:
            break
        yearly.append({
            "year": year_no,
            "principal_paid": round(sum(r[2] for r in rows)),
            "interest_paid": round(sum(r[1] for r in rows)),
            "balance": round(rows[-1][3]),
        })

    return {
        "emi": round(emi),
        "total_interest": round(total_interest),
        "total_payment": round(total_payment),
        "months": len(plan),
        "principal_percent": round(loan_amount / total_payment * 100),
        "interest_percent": 100 - round(loan_amount / total_payment * 100),
        "yearly": yearly,
        "extra_used": extra_monthly > 0,
        "months_saved": len(normal) - len(plan),
        "interest_saved": round(normal_interest - total_interest),
        "normal_months": len(normal),
    }


# ---------------------------------------------------------------------------
# Module 3: AI Credit Risk Analyzer
# ---------------------------------------------------------------------------

def analyse_risk(credit_score, monthly_income, existing_emi, loan_amount,
                 tenure_months, missed_payments, job_years, interest_rate):
    """
    Give a risk score from 0 (very safe) to 100 (very risky).
    Five factors, each with its own maximum points (they add up to 100):
        Credit score 35, EMI burden 25, Missed payments 20,
        Job stability 10, Loan size 10
    """
    new_emi = calculate_emi(loan_amount, interest_rate, tenure_months)
    foir = (existing_emi + new_emi) / monthly_income
    loan_to_income = loan_amount / (monthly_income * 12)

    # (name, points earned, maximum points, what it means, how to improve)
    parts = [
        ("Credit score",
         clamp((900 - credit_score) / 600) * 35, 35,
         f"Your score is {credit_score}. A score near 900 means the lowest risk.",
         "Pay every bill on time and keep card usage low to raise your score."),
        ("EMI burden",
         clamp(foir / 0.8) * 25, 25,
         f"With this loan, {foir * 100:.0f}% of your income goes to EMIs.",
         "Choose a smaller loan or a longer period to bring the EMI down."),
        ("Missed payments",
         min(missed_payments, 4) / 4 * 20, 20,
         f"You missed {missed_payments} payment(s) in the last 2 years.",
         "Avoid any new missed payments. Old ones fade slowly over time."),
        ("Job stability",
         (1 - min(job_years, 5) / 5) * 10, 10,
         f"You have worked {job_years:g} year(s) in your current job or business.",
         "A longer work history makes lenders more comfortable."),
        ("Loan size",
         clamp(loan_to_income / 5) * 10, 10,
         f"The loan is {loan_to_income:.1f} times your yearly income.",
         "Borrowing less compared with your income lowers the risk."),
    ]

    score = round(sum(p[1] for p in parts))
    if score < 30:
        category = "Low"
    elif score < 55:
        category = "Medium"
    else:
        category = "High"

    breakdown = [{"name": p[0], "points": round(p[1], 1), "max_points": p[2],
                  "detail": p[3]} for p in parts]

    # Advice: pick the two factors that use up most of their maximum points
    worst = sorted(parts, key=lambda p: p[1] / p[2], reverse=True)[:2]
    tips = [p[4] for p in worst if p[1] / p[2] >= 0.3]
    if not tips:
        tips = ["Your profile looks healthy. Keep paying on time."]

    return {
        "score": score,
        "category": category,
        "breakdown": breakdown,
        "tips": tips,
        "new_emi": round(new_emi),
    }


# ---------------------------------------------------------------------------
# Module 4: Smart Loan Recommendation System
# ---------------------------------------------------------------------------

# SAMPLE loan types for learning. These are not real bank offers.
LOAN_TYPES = [
    {"name": "Home Loan", "purpose": "home", "rate": 8.75, "min_score": 700,
     "min_amount": 500000, "max_amount": 50000000, "max_months": 360},
    {"name": "Education Loan", "purpose": "education", "rate": 9.5, "min_score": 650,
     "min_amount": 50000, "max_amount": 5000000, "max_months": 180},
    {"name": "Vehicle Loan", "purpose": "vehicle", "rate": 9.5, "min_score": 680,
     "min_amount": 100000, "max_amount": 5000000, "max_months": 84},
    {"name": "Personal Loan", "purpose": "personal", "rate": 12.5, "min_score": 700,
     "min_amount": 25000, "max_amount": 3000000, "max_months": 60},
    {"name": "Business Loan", "purpose": "business", "rate": 13.0, "min_score": 700,
     "min_amount": 100000, "max_amount": 10000000, "max_months": 84},
]


def recommend_loans(purpose, loan_amount, tenure_months, monthly_income,
                    existing_emi, credit_score):
    """Test every loan type against the person's profile, then rank them."""
    goal = "personal" if purpose == "other" else purpose

    # A better credit score earns a lower interest rate
    if credit_score >= 800:
        rate_change = -0.5
    elif credit_score >= 700:
        rate_change = 0
    else:
        rate_change = 1.0

    results = []
    for loan in LOAN_TYPES:
        rate = loan["rate"] + rate_change
        emi = calculate_emi(loan_amount, rate, tenure_months)
        foir = (existing_emi + emi) / monthly_income

        reasons = []                  # reasons this loan does not fit
        if loan["purpose"] != goal and loan["purpose"] != "personal":
            reasons.append(f"It is made for {loan['purpose']} loans, not for your goal.")
        if credit_score < loan["min_score"]:
            reasons.append(f"It needs a credit score of {loan['min_score']} or more.")
        if not loan["min_amount"] <= loan_amount <= loan["max_amount"]:
            reasons.append(f"It lends between {inr(loan['min_amount'])} "
                           f"and {inr(loan['max_amount'])}.")
        if tenure_months > loan["max_months"]:
            reasons.append(f"The longest period is {loan['max_months'] // 12} years.")
        if foir > MAX_FOIR:
            reasons.append(f"Your EMIs would take {foir * 100:.0f}% of income (limit 50%).")

        eligible = len(reasons) == 0

        # Ranking points: goal match (max 40) + affordability (max 30) + low rate
        goal_points = 40 if loan["purpose"] == goal else 10
        afford_points = clamp(1 - foir / MAX_FOIR) * 30
        rate_points = max(0, 15 - rate) * 2
        points = round(goal_points + afford_points + rate_points)

        results.append({
            "name": loan["name"],
            "rate": round(rate, 2),
            "emi": round(emi),
            "foir_percent": round(foir * 100, 1),
            "eligible": eligible,
            "points": points,
            "reasons": reasons,
        })

    # Loans that fit come first, best points on top
    results.sort(key=lambda x: (not x["eligible"], -x["points"]))
    if results[0]["eligible"]:
        results[0]["best"] = True
        summary = f"{results[0]['name']} is the best fit for you."
    else:
        summary = "No loan type fits yet. See the reasons below and adjust your inputs."

    return {"summary": summary, "loans": results}
