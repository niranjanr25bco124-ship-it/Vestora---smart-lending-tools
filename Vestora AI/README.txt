VESTORA - Smart lending tools (college project)
================================================

STEP 1. COPY THE FILES
----------------------
Open this zip file, select everything inside it, copy, and paste into your
"Vestora AI" folder on the Desktop. When Windows asks, choose
"Replace the files in the destination".

Your folder should now contain: backend, frontend, requirements.txt, README.txt


STEP 2. OPEN COMMAND PROMPT IN THE FOLDER
-----------------------------------------
Press the Windows key, type cmd, press Enter. Then type:

    cd /d "%USERPROFILE%\Desktop\Vestora AI"

You should see:  ...\Desktop\Vestora AI>
If it says "cannot find the path", the folder is somewhere else. Type  cd /d
(with a space after it) and drag the Vestora AI folder into the black window,
then press Enter.


STEP 3. CREATE A PRIVATE PYTHON WORKSPACE (only the first time)
---------------------------------------------------------------
    python -m venv venv

It waits a few seconds and prints nothing. A "venv" folder appears.


STEP 4. TURN THE WORKSPACE ON
-----------------------------
    venv\Scripts\activate

You should see (venv) at the start of the line.
If you get a red error, you are probably in PowerShell. Use Command Prompt.


STEP 5. INSTALL THE LIBRARIES (only the first time)
---------------------------------------------------
    pip install -r requirements.txt

You should see "Successfully installed ..." at the end.
If it says pip is not recognized, use:  python -m pip install -r requirements.txt
If it shows a network error, check your internet and run it again.


STEP 6. START THE WEBSITE
-------------------------
    python -m uvicorn backend.app:app --reload

You should see:  Uvicorn running on http://127.0.0.1:8000
Leave this window open while you use the website.


STEP 7. OPEN IT IN YOUR BROWSER
-------------------------------
Go to:  http://127.0.0.1:8000

To check only the server, go to:  http://127.0.0.1:8000/api/health
It should show:  {"status":"ok"}

To stop the website: click the black window and press Ctrl + C.

NEXT TIME you only need Steps 2, 4 and 6.


WHAT EACH FILE DOES (for your viva)
-----------------------------------
frontend/index.html   The page: menu, the 4 forms, and empty result boxes.
frontend/style.css    The light glassmorphism design.
frontend/script.js    Sends the form to the backend and draws the answer.
backend/app.py        The web server (FastAPI). It receives the form data.
backend/logic.py      All the calculations. Plain Python, easy to read.
requirements.txt      The libraries to install: fastapi and uvicorn.

How the pieces talk:
  You fill a form -> script.js sends it to app.py -> app.py calls logic.py
  -> the answer goes back to script.js -> script.js shows it on the page.


HOW THE 4 MODULES WORK (for your viva)
--------------------------------------
The "AI" here is rule-based scoring. Every rule is written in logic.py, so you
can explain exactly why each answer appears. It is not machine learning.

1. Smart Loan Eligibility Checker
   Five rules: age 21-60, age at loan end 65 or less, credit score 650 or more,
   minimum income (15,000 salaried / 20,000 self-employed), and total EMIs
   at most 50% of income (this ratio is called FOIR).

2. AI EMI & Repayment Planner
   EMI = P x r x (1+r)^n / ((1+r)^n - 1)
   P = loan amount, r = monthly interest rate, n = number of months.
   Each month: interest is paid first, the rest reduces the loan.
   Extra monthly payment shortens the loan and cuts the interest.

3. AI Credit Risk Analyzer
   Risk score 0 to 100 (higher = riskier) from five factors:
   credit score 35 points, EMI burden 25, missed payments 20,
   job stability 10, loan size 10.
   Below 30 = Low, 30 to 54 = Medium, 55 and above = High.

4. Smart Loan Recommendation System
   Tests 5 sample loan types (home, education, vehicle, personal, business).
   Ranking points = goal match (up to 40) + affordability (up to 30) + low
   interest rate. Loans that break a rule are shown with the reason.

Note: interest rates and loan rules are SAMPLE values for learning.
They are not real bank offers.
