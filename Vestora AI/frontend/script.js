// script.js - connects the website forms to the backend, draws the answers
// (cards, charts) and runs the animations.

// Do the people using this page want less movement? (a system setting)
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Turn a number into Indian rupees, e.g. 800000 -> ₹8,00,000
const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

// Make text safe before putting it into the page
const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Draw an icon from the icon set at the top of index.html
const icon = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;


// ---------- 1. Switching between the 4 modules ----------
const tabs = document.querySelectorAll(".tab");
const modules = document.querySelectorAll(".module");
const pageTitle = document.getElementById("page-title");
const pageLead = document.getElementById("page-lead");

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.removeAttribute("aria-current"));
    tab.setAttribute("aria-current", "true");
    // Show the chosen module, hide the others
    modules.forEach((m) => { m.hidden = (m.id !== tab.dataset.target); });
    // Change the big heading at the top
    pageTitle.textContent = tab.dataset.title;
    pageLead.textContent = tab.dataset.lead;
  });
});


// ---------- 2. Animation helpers ----------

// Count a number up from 0 (or from a start value) to its final value
function countTo(el, to, from = 0) {
  const prefix = el.dataset.prefix || "";
  const suffix = el.dataset.suffix || "";
  const decimals = Number(el.dataset.decimals || 0);
  const show = (v) => {
    const text = decimals
      ? v.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : Math.round(v).toLocaleString("en-IN");
    el.textContent = prefix + text + suffix;
  };
  if (reduceMotion) { show(to); return; }
  const start = performance.now();
  const duration = 1100;
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    show(from + (to - from) * (1 - Math.pow(1 - t, 3)));   // starts fast, ends slowly
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// After new results are put on the page: count numbers up, fill bars, draw lines
function animateIn(box) {
  box.querySelectorAll("[data-count]").forEach((el) => countTo(el, Number(el.dataset.count)));
  // Wait two frames so the browser first paints the empty state, then animates to the final state
  requestAnimationFrame(() => requestAnimationFrame(() => {
    box.querySelectorAll("[data-w]").forEach((el) => { el.style.width = el.dataset.w; });
    box.querySelectorAll("[data-dash]").forEach((el) => { el.style.strokeDasharray = el.dataset.dash; });
    box.querySelectorAll("[data-offset]").forEach((el) => { el.style.strokeDashoffset = el.dataset.offset; });
    box.querySelectorAll("[data-turn]").forEach((el) => { el.style.transform = `rotate(${el.dataset.turn})`; });
    box.querySelectorAll(".draw").forEach((el) => { el.style.strokeDashoffset = 0; });
    box.querySelectorAll(".area").forEach((el) => el.classList.add("show"));
  }));
}


// ---------- 3. The floating loan card at the top ----------
function setCardNumber(id, value) {
  const el = document.getElementById(id);
  const from = Number(el.dataset.value || 0);
  el.dataset.prefix = "₹";
  el.dataset.value = value;
  countTo(el, value, from);
}

function updateHeroCard(sent, answer, label) {
  const best = answer.loans && answer.loans.find((l) => l.best);
  const emi = answer.emi ?? answer.new_emi ?? (best ? best.emi : null);
  if (sent.loan_amount) setCardNumber("hc-amount", sent.loan_amount);
  if (emi !== null) setCardNumber("hc-emi", emi);
  document.getElementById("hc-src").textContent = label;
}

// The card tilts a little toward the mouse
const heroCard = document.querySelector(".hero-card");
if (heroCard && !reduceMotion) {
  heroCard.addEventListener("mousemove", (e) => {
    const box = heroCard.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    heroCard.style.setProperty("--ry", (x * 18 - 4) + "deg");
    heroCard.style.setProperty("--rx", (4 - y * 16) + "deg");
  });
  heroCard.addEventListener("mouseleave", () => {
    heroCard.style.removeProperty("--ry");
    heroCard.style.removeProperty("--rx");
  });
}


// ---------- 4. Sending a form to the backend ----------
async function sendForm(form) {
  // Collect everything typed in the form into one object
  const data = {};
  new FormData(form).forEach((value, key) => {
    if (key === "tenure_years") {
      // The backend wants months, the form asks for years
      data.tenure_months = Math.round(Number(value) * 12);
    } else if (value === "" || isNaN(Number(value))) {
      data[key] = value;              // words such as "salaried"
    } else {
      data[key] = Number(value);      // numbers
    }
  });

  let response;
  try {
    response = await fetch(form.dataset.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch (err) {
    throw new Error("Could not reach the server. Check that it is running in the terminal.");
  }

  if (response.status === 422) {
    throw new Error("Please check your numbers. Every box needs a value inside its allowed range.");
  }
  if (!response.ok) {
    let message = "Something went wrong. Please try again.";
    try { message = (await response.json()).detail || message; } catch (e) { /* keep default */ }
    throw new Error(message);
  }
  return { sent: data, answer: await response.json() };
}


// ---------- 5. Chart helpers ----------

// Turn a list of [x, y] points into a smooth curved SVG path
function smoothPath(points) {
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

// A small card with an icon, a label and a number that counts up
function kpi(style, iconName, label, value, options = {}) {
  const { prefix = "₹", suffix = "", decimals = 0, delay = 0, extra = "" } = options;
  const shown = decimals ? value.toFixed(decimals) : Math.round(value).toLocaleString("en-IN");
  return `
    <div class="kpi ${style} rise" style="--d:${delay}s">
      <span class="chip">${icon(iconName)}</span>
      <p>${esc(label)}</p>
      <b data-count="${value}" data-prefix="${prefix}" data-suffix="${suffix}" data-decimals="${decimals}">${prefix}${shown}${suffix}</b>
      ${extra}
    </div>`;
}


// ---------- 6. Drawing the answer for each module ----------

// Module 1: eligibility
function renderEligibility(r) {
  const checks = r.checks.map((c, i) => `
    <li class="check ${c.passed ? "pass" : "fail"}" style="--d:${0.3 + i * 0.07}s">
      <span class="mark">${icon(c.passed ? "check" : "x")}</span>
      <div><b>${esc(c.name)}</b><small>${esc(c.detail)}</small></div>
      <span class="pill">${c.passed ? "Passed" : "Not met"}</span>
    </li>`).join("");

  const meter = `
    <div class="meter"><i class="fillx ${r.foir_percent > 50 ? "bad" : "good"}" data-w="${Math.min(100, r.foir_percent)}%"></i><span class="limit"></span></div>
    <div class="scale"><span>0%</span><span>Limit 50%</span><span>100%</span></div>`;

  return `
    <div class="verdict ${r.eligible ? "good" : "bad"} rise">
      <span class="verdict-ico">${icon(r.eligible ? "shield-check" : "x")}</span>
      <div>
        <h3>${r.eligible ? "You are likely eligible" : "Not eligible yet"}</h3>
        <p>${esc(r.summary)}</p>
      </div>
    </div>
    <div class="kpis">
      ${kpi("blue", "wallet", "New monthly EMI", r.new_emi, { delay: 0.08 })}
      ${kpi("", "percent", "Income going to EMIs", r.foir_percent, { prefix: "", suffix: "%", decimals: 1, delay: 0.14, extra: meter })}
      ${kpi("peach", "coin", "Most you could borrow", r.max_loan, { delay: 0.2 })}
    </div>
    <div class="card rise" style="--d:.24s">
      <h3>Rule checks</h3>
      <ul class="checks">${checks}</ul>
    </div>`;
}

// Module 2: EMI planner
function renderEmi(r, sent) {
  // --- Donut: loan amount vs interest ---
  const donut = `
    <svg class="donut" viewBox="0 0 42 42" role="img" aria-label="${r.principal_percent}% loan amount, ${r.interest_percent}% interest">
      <circle class="d-int" cx="21" cy="21" r="15.9155"></circle>
      <circle class="d-pr" cx="21" cy="21" r="15.9155" transform="rotate(-90 21 21)"
              style="stroke-dasharray:0 100" data-dash="${r.principal_percent} ${100 - r.principal_percent}"></circle>
      <text class="donut-num" x="21" y="22.5">${r.interest_percent}%</text>
      <text class="donut-sub" x="21" y="27">is interest</text>
    </svg>`;

  // --- Line chart: how the balance falls year by year ---
  const W = 400, H = 190, left = 10, right = 10, top = 14, bottom = 26;
  const years = r.yearly.length;
  const balances = [sent.loan_amount, ...r.yearly.map((y) => y.balance)];
  const pts = balances.map((b, i) => [
    left + (i / years) * (W - left - right),
    top + (1 - b / sent.loan_amount) * (H - top - bottom),
  ]);
  const line = smoothPath(pts);
  const base = H - bottom;
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base} Z`;
  const gridLines = [0.25, 0.5, 0.75].map((f) => {
    const y = (top + f * (H - top - bottom)).toFixed(1);
    return `<line class="grid" x1="${left}" x2="${W - right}" y1="${y}" y2="${y}"></line>`;
  }).join("");
  const dots = years <= 12
    ? pts.slice(1).map((p, i) => `<circle class="dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.6"><title>End of year ${i + 1}: ${rupee(balances[i + 1])} left</title></circle>`).join("")
    : "";
  const lineChart = `
    <svg class="line-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Loan balance falling to zero over ${years} years">
      <defs>
        <linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2a5bff" stop-opacity="0.35"/>
          <stop offset="1" stop-color="#2a5bff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${gridLines}
      <path class="area" d="${area}"></path>
      <path class="draw" pathLength="1" d="${line}"></path>
      ${dots}
      <text x="${left}" y="${H - 8}">Start</text>
      <text x="${W - right}" y="${H - 8}" text-anchor="end">Year ${years}</text>
    </svg>`;

  // --- Bars: loan repaid and interest paid in each year ---
  const maxTotal = Math.max(...r.yearly.map((y) => y.principal_paid + y.interest_paid));
  const chartHeight = 150;
  const bars = r.yearly.map((y, i) => {
    const total = y.principal_paid + y.interest_paid;
    const height = Math.max(8, Math.round((total / maxTotal) * chartHeight));
    return `
      <div class="bar-col" tabindex="0" role="img" style="--i:${i}"
           aria-label="Year ${y.year}: loan ${rupee(y.principal_paid)}, interest ${rupee(y.interest_paid)}"
           data-tip="Year ${y.year}: loan ${rupee(y.principal_paid)}, interest ${rupee(y.interest_paid)}">
        <div class="bar-stack" style="height:${height}px">
          <span class="seg-int" style="flex:${y.interest_paid}"></span>
          <span class="seg-pr" style="flex:${y.principal_paid}"></span>
        </div>
        <small>${y.year}</small>
      </div>`;
  }).join("");

  const rows = r.yearly.map((y) => `
    <tr><td>Year ${y.year}</td><td>${rupee(y.principal_paid)}</td><td>${rupee(y.interest_paid)}</td><td>${rupee(y.balance)}</td></tr>`).join("");

  const saving = r.extra_used ? `
    <div class="card saving rise" style="--d:.2s">
      <span class="chip">${icon("trend")}</span>
      <div>
        <h3>Your extra payment helps</h3>
        <div class="saving-nums">
          <div><b data-count="${r.months_saved}" data-suffix=" months">${r.months_saved} months</b><span>earlier (${r.months} instead of ${r.normal_months})</span></div>
          <div><b data-count="${r.interest_saved}" data-prefix="₹">${rupee(r.interest_saved)}</b><span>interest saved</span></div>
        </div>
      </div>
    </div>` : "";

  return `
    <div class="kpis">
      ${kpi("blue", "wallet", "Monthly EMI", r.emi, { delay: 0.05 })}
      ${kpi("", "percent", "Total interest", r.total_interest, { delay: 0.11 })}
      ${kpi("peach", "coin", "Total you will pay", r.total_payment, { delay: 0.17 })}
    </div>
    ${saving}
    <div class="pair">
      <div class="card rise" style="--d:.22s">
        <h3>Where your money goes</h3>
        <div class="donut-wrap">
          ${donut}
          <div class="legend">
            <span><em style="background:var(--blue)"></em>Loan amount <b>${r.principal_percent}%</b></span>
            <span><em style="background:var(--orange)"></em>Interest <b>${r.interest_percent}%</b></span>
          </div>
        </div>
      </div>
      <div class="card rise" style="--d:.28s">
        <h3>Balance left over time</h3>
        ${lineChart}
      </div>
    </div>
    <div class="card rise" style="--d:.34s">
      <h3>Each year: loan repaid and interest paid</h3>
      <div class="bars">${bars}</div>
      <div class="bar-legend">
        <span><em style="background:var(--blue)"></em>Loan repaid</span>
        <span><em style="background:var(--orange)"></em>Interest paid</span>
        <span>Hover over a bar to see the amounts.</span>
      </div>
    </div>
    <div class="card rise" style="--d:.4s">
      <h3>Year by year</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Year</th><th>Loan repaid</th><th>Interest paid</th><th>Balance left</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
}

// Module 3: credit risk
function renderRisk(r) {
  const circumference = 2 * Math.PI * 54;                         // length of the ring
  const offset = circumference * (1 - r.score / 100);             // hide the unused part

  const factors = r.breakdown.map((f) => `
    <div class="factor">
      <div class="factor-top"><span>${esc(f.name)}</span><span>${f.points} of ${f.max_points}</span></div>
      <div class="meter"><i class="fillx" data-w="${(f.points / f.max_points) * 100}%"></i></div>
      <small>${esc(f.detail)}</small>
    </div>`).join("");

  const tips = r.tips.map((t) => `<li>${esc(t)}</li>`).join("");

  return `
    <div class="risk-grid">
      <div class="card navy rise">
        <svg class="gauge" viewBox="0 0 120 120" role="img" aria-label="Risk score ${r.score} out of 100">
          <circle class="ring-bg" cx="60" cy="60" r="54"></circle>
          <circle class="ring ${r.category}" cx="60" cy="60" r="54"
                  stroke-dasharray="${circumference}" style="stroke-dashoffset:${circumference}"
                  data-offset="${offset}"></circle>
          <g class="needle" data-turn="${r.score * 3.6}deg">
            <path d="M60 9 L63.2 31 Q60 33.5 56.8 31 Z"></path>
          </g>
          <text class="gauge-num" x="60" y="64" data-count="${r.score}">${r.score}</text>
          <text class="gauge-sub" x="60" y="80">out of 100</text>
        </svg>
        <h3>${r.category} risk</h3>
        <p>Lower is better. This loan's EMI would be ${rupee(r.new_emi)} a month.</p>
      </div>
      <div class="card rise" style="--d:.1s">
        <h3>What drives your score</h3>
        <div class="factors">${factors}</div>
      </div>
    </div>
    <div class="card tips-card rise" style="--d:.2s">
      <span class="chip">${icon("bulb")}</span>
      <div>
        <h3>How to improve</h3>
        <ul>${tips}</ul>
      </div>
    </div>`;
}

// Module 4: recommendation
function renderRecommend(r) {
  const cards = r.loans.map((l, i) => {
    const cls = l.best ? "best" : (l.eligible ? "alt" : "no");
    const badge = l.best ? "Best fit" : (l.eligible ? "Also fits" : "Not a fit");
    const reasons = l.reasons.length
      ? `<ul>${l.reasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
    return `
      <article class="reco ${cls} rise" style="--d:${0.08 + i * 0.07}s">
        <div class="reco-head">
          <span class="badge ${l.eligible ? "" : "no"}">${badge}</span>
          ${l.best ? `<span class="arrow-btn">${icon("arrow")}</span>` : ""}
        </div>
        <h3>${esc(l.name)}</h3>
        <p class="reco-emi"><b data-count="${l.emi}" data-prefix="₹">${rupee(l.emi)}</b><span>a month</span></p>
        <div class="reco-facts">
          <span>Interest <b>${l.rate}%</b></span>
          <span>Income going to EMIs <b>${l.foir_percent}%</b></span>
        </div>
        <div class="points">
          <span>Match points</span>
          <div class="meter"><i class="fillx" data-w="${Math.min(100, l.points)}%"></i></div>
          <b>${l.points}</b>
        </div>
        ${reasons}
      </article>`;
  }).join("");

  return `
    <h3 class="reco-title rise">${esc(r.summary)}</h3>
    <div class="reco-list">${cards}</div>`;
}

// Which drawing function belongs to which form (matches data-render in the HTML)
const renderers = {
  eligibility: renderEligibility,
  emi: renderEmi,
  risk: renderRisk,
  recommend: renderRecommend,
};


// ---------- 7. Connect every form ----------
document.querySelectorAll("form[data-endpoint]").forEach((form) => {
  const resultBox = form.closest(".module").querySelector(".result");
  const button = form.querySelector("button.primary");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();                       // stop the page from reloading
    const label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = "<span>Working...</span>";
    try {
      const { sent, answer } = await sendForm(form);
      resultBox.innerHTML = renderers[form.dataset.render](answer, sent);
      animateIn(resultBox);
      if (form.dataset.render === "eligibility" && answer.eligible) confetti();
      updateHeroCard(sent, answer, form.dataset.label);
      // On small screens the result is below the form, so scroll down to it
      if (window.innerWidth < 860) {
        resultBox.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
    } catch (err) {
      resultBox.innerHTML = `
        <div class="card empty rise" role="alert">
          <span class="empty-ico bad">${icon("x")}</span>
          <p>${esc(err.message)}</p>
        </div>`;
    } finally {
      button.disabled = false;
      button.innerHTML = label;
    }
  });
});


// ---------- 8. "Try an example" buttons ----------
document.querySelectorAll(".example").forEach((btn) => {
  btn.addEventListener("click", () => {
    const form = btn.closest(".module").querySelector("form");
    const values = JSON.parse(btn.dataset.values);
    Object.entries(values).forEach(([name, value]) => { form.elements[name].value = value; });
    form.requestSubmit();                         // same as pressing the main button
    form.closest(".module").querySelector(".result")
      .scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  });
});


// ---------- 9. Confetti for a good eligibility result ----------
function confetti() {
  if (reduceMotion) return;
  const colors = ["#2a5bff", "#27b6e0", "#ff8a1f", "#ffc15c", "#35c58f"];
  for (let i = 0; i < 110; i++) {
    const bit = document.createElement("i");
    bit.className = "confetti";
    bit.style.left = Math.random() * 100 + "vw";
    bit.style.background = colors[i % colors.length];
    document.body.appendChild(bit);
    const drift = (Math.random() - 0.5) * 240;
    bit.animate(
      [
        { transform: "translate(0, 0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${drift}px, 105vh) rotate(${Math.random() * 900}deg)`, opacity: 0.7 },
      ],
      { duration: 1600 + Math.random() * 1400, delay: Math.random() * 300, easing: "cubic-bezier(.3,.4,.6,1)", fill: "both" }
    ).onfinish = () => bit.remove();              // clean up after falling
  }
}


// ---------- 10. Ticker: show the sample rates used by the backend ----------
async function loadTicker() {
  const track = document.getElementById("ticker-track");
  const set = track.querySelector(".ticker-set");
  try {
    // Send the default recommendation form and read the loan names and rates from the answer
    const { answer } = await sendForm(document.querySelector('form[data-render="recommend"]'));
    set.innerHTML = "<span>Sample rates</span>" +
      answer.loans.map((l) => `<span>${esc(l.name)} <b>${esc(l.rate)}%</b></span>`).join("");
  } catch (err) {
    // Server not reachable: keep the plain text that is already in the strip
  }
  const copy = set.cloneNode(true);               // a second copy makes the loop seamless
  copy.setAttribute("aria-hidden", "true");
  track.appendChild(copy);
}
loadTicker();


// ---------- 11. Dark mode button ----------
const themeBtn = document.getElementById("theme-btn");
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const text = dark ? "Switch to light mode" : "Switch to dark mode";
  themeBtn.setAttribute("aria-label", text);
  themeBtn.title = text;
}
setTheme(document.documentElement.dataset.theme === "dark");
themeBtn.addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  setTheme(dark);
  try { localStorage.setItem("vestora-theme", dark ? "dark" : "light"); } catch (e) { /* not saved */ }
});
