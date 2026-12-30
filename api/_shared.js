// Shared validation and prompt-building for Vercel serverless functions.
// Mirrors the energy community data and prompt logic from the client,
// but runs server-side where it can't be tampered with.

/* ── Energy community zip codes (IRS-designated, Fresno/SJV) ─ */
export const ENERGY_COMMUNITY_ZIPS = new Set([
  "93650","93611","93612","93619","93720","93722","93723","93725",
  "93726","93727","93728","93702","93703","93704","93705","93706",
  "93710","93711","93721","93730","93741","93657","93631","93662",
  "93648","93609","93640","93660","93230","93234","93242","93266",
]);

/* ── Allowed values for select fields ─────────────────────── */
export const VALID_SQ_FT = new Set([
  "Under 1,200 sq ft", "1,200–1,800 sq ft", "1,800–2,400 sq ft",
  "2,400–3,200 sq ft", "3,200+ sq ft",
]);
export const VALID_HOME_AGE = new Set([
  "Built before 1980", "1980–2000", "2000–2015", "After 2015",
]);
export const VALID_SOLAR = new Set([
  "No solar", "Yes — with battery", "Yes — without battery", "Considering it",
]);
export const VALID_FRUSTRATIONS = new Set([
  "The cost keeps going up",
  "I can't stay comfortable without a huge bill",
  "I've looked into solar but it's confusing",
  "I have solar but it's not saving what I was told",
  "I just want predictable bills",
  "The grid feels unreliable",
]);

/* ── Server-side sanitizer ────────────────────────────────── */
export function sanitize(str) {
  return String(str || "").replace(/[<>"'&]/g, "").trim().slice(0, 500);
}

/* ── Input validation ─────────────────────────────────────── */
export function validateInputs(inputs) {
  const errors = [];
  if (!inputs || typeof inputs !== "object") return ["Invalid request body"];

  const { zipCode, monthlyBill, squareFootage, homeAge, solarStatus, frustrations } = inputs;

  if (!zipCode || !/^\d{5}$/.test(String(zipCode).trim()))
    errors.push("Invalid zip code");

  const bill = Number(monthlyBill);
  if (!monthlyBill || isNaN(bill) || bill < 1 || bill > 9999)
    errors.push("Monthly bill must be between $1 and $9,999");

  if (!VALID_SQ_FT.has(squareFootage))
    errors.push("Invalid home size selection");

  if (!VALID_HOME_AGE.has(homeAge))
    errors.push("Invalid home age selection");

  if (!VALID_SOLAR.has(solarStatus))
    errors.push("Invalid solar status selection");

  if (!Array.isArray(frustrations) || frustrations.length === 0 || frustrations.length > 6)
    errors.push("Select 1–6 frustrations");

  if (Array.isArray(frustrations) && frustrations.some(f => !VALID_FRUSTRATIONS.has(f)))
    errors.push("Invalid frustration selection");

  return errors;
}

/* ── Server-side prompt builder ───────────────────────────── */
export function buildPrompt({ zipCode, monthlyBill, squareFootage, homeAge, solarStatus, frustrations }) {
  const zip = sanitize(zipCode).trim();
  const inEC = ENERGY_COMMUNITY_ZIPS.has(zip);
  const frustrationsStr = frustrations.map(f => sanitize(f)).join("; ");
  const bill = Math.max(1, Math.min(9999, Number(monthlyBill) || 260));
  const lockedLow  = Math.round(bill * 0.70);
  const lockedHigh = Math.round(bill * 0.75);

  return `You are an energy cost analyst writing a personalized PG&E electricity report for a homeowner in Fresno / San Joaquin Valley, California.

HOMEOWNER INPUTS:
- Zip code: ${zip}
- Average summer PG&E bill: $${bill}/month
- Home size: ${sanitize(squareFootage)}
- Home age: ${sanitize(homeAge)}
- Current solar status: ${sanitize(solarStatus)}
- Primary frustrations: ${frustrationsStr}

REFERENCE DATA:
- PG&E average residential rate (2026): ~$0.41/kWh for bundled customers
- PG&E base service charge: $24/month starting March 2026
- PG&E historical rate increase: averaging 6.5% annually over last 5 years
- Fresno average: $3,123/year — highest electricity cost of any US city
- PG&E approved 6 rate hikes in 2024; additional increases proposed through 2030
- NEM 3.0 (effective April 2023): reduced solar export credits by ~75%
- Under NEM 3.0, solar-only systems (without battery) are significantly less financially effective
- Battery attachment rates jumped from 11% to nearly 70% post-NEM 3.0
- Federal 30% residential solar tax credit expired Dec 31, 2025
- In 2026, the federal tax credit is available only through leases and PPAs, and only for projects that start construction by July 4, 2026 or are finished by the end of 2027.
- Energy community designation can add +10% to the tax credit (total up to 40%)
- Common problems: systems undersized by salespeople, not enough battery for peak hours (4–9 PM), true-up surprises
- Properly sized solar + battery with correct financing can lock in monthly payment ~25–30% below current PG&E bill

ENERGY COMMUNITY STATUS FOR THIS HOMEOWNER:
${inEC
    ? `Zip code ${zip} IS in the IRS-designated energy community list. Mention this specifically — it means enhanced financing terms can be passed through.`
    : `Zip code ${zip} is NOT on the confirmed energy community list. Note that nearby areas may qualify and it's worth a quick check, without overpromising.`
}

WRITING INSTRUCTIONS:
Write a 4-section personalized report. Tone: direct, empathetic, data-driven. Like a smart neighbor who happens to be an energy analyst — not a salesperson. Use second person ("you"/"your"). Reference their specific inputs naturally throughout.

SECTION 1: ## Your PG&E Reality
- Calculate projected annual cost for years 1, 5, 10, and 25 at 6.5% annual increases
- Calculate total 25-year projected spend
- Reference Fresno context (extreme heat, AC as survival, highest electricity cost city in the US)
- If bill is above $300, acknowledge this is significantly above average
- If home is pre-2000, mention older insulation and windows amplify the problem
- Mention the $24/month base service charge that hits everyone regardless of usage

SECTION 2: ## Why Solar Works For Some Fresno Homeowners And Not Others
- Explain NEM 2.0 vs NEM 3.0 split — why neighbors who installed before April 2023 are happy
- Explain why battery is now mandatory (75% export credit reduction, peak hour economics)
- Address the undersizing problem — salespeople designing to win on price, not cover actual usage
- If frustrations include "I have solar but it's not saving what I was told" — address directly
- If frustrations include "I've looked into solar but it's confusing" — validate the confusion
- If frustrations include "The grid feels unreliable" — mention battery provides backup power

SECTION 3: ## What A Properly Designed System Would Look Like For Your Home
- Based on $${bill}/month and ${sanitize(squareFootage)}, estimate rough system size (kW panels, kWh battery)
- Estimate locked monthly payment range (~$${lockedLow}–$${lockedHigh}/month)
- Contrast: PG&E bill goes up every year vs. locked payment stays flat for 25 years
- Mention they own the equipment from day one
${inEC ? "- Mention the energy community designation benefit passes through the financing structure" : ""}
- DO NOT name specific products, companies, or brands
- Use "estimated" and "projected" language throughout

SECTION 4: ## What Happens Next
- Frame as: run actual numbers on their specific roof, usage pattern, and rate plan
- 15-minute conversation with someone who designs based on engineering, not sales quotas
- No obligation, no commitment — just their real numbers
- Make them WANT to talk, not feel pressured

FORMAT:
- Use ## headers exactly as shown above
- Bold key numbers with **text**
- Short paragraphs (2–3 sentences max)
- Total length: 650–900 words
- End with one forward-motion sentence (no exclamation marks)`;
}

/* ── Disposable / temporary email domain blocklist ────────── */
const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "tempmail.com",
  "throwaway.email", "yopmail.com", "sharklasers.com", "guerrillamailblock.com",
  "grr.la", "dispostable.com", "mailnesia.com", "maildrop.cc", "discard.email",
  "trashmail.com", "trashmail.net", "trashmail.me", "10minutemail.com",
  "tempail.com", "temp-mail.org", "fakeinbox.com", "mailcatch.com",
  "mohmal.com", "burnermail.io", "getnada.com", "emailondeck.com",
  "mintemail.com", "tmail.ws", "harakirimail.com", "crazymailing.com",
  "mailsac.com", "inboxkitten.com", "33mail.com", "malinactor.com",
  "tempinbox.com", "spamgourmet.com", "mytemp.email", "tempr.email",
  "dropmail.me", "mailnull.com", "spamfree24.org", "jetable.org",
  "trash-mail.com", "getairmail.com", "filzmail.com", "mailexpire.com",
  "tempmailo.com", "tempmailaddress.com", "luxusmail.org", "tmpmail.net",
  "tmpmail.org", "boun.cr", "mt2015.com", "tmail.link",
]);

/* ── Email validation helpers ─────────────────────────────── */
function isDisposableEmail(email) {
  const domain = email.split("@")[1]?.toLowerCase();
  return !domain || DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

/* ── US phone number validation ───────────────────────────── */
function isValidUSPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  // Accept 10 digits, or 11 starting with 1 (country code)
  if (digits.length === 11 && digits[0] === "1") {
    return isValidNANPNumber(digits.slice(1));
  }
  if (digits.length === 10) {
    return isValidNANPNumber(digits);
  }
  return false;
}

function isValidNANPNumber(tenDigits) {
  const areaCode = tenDigits.slice(0, 3);
  const exchange = tenDigits.slice(3, 6);
  // Area code and exchange can't start with 0 or 1
  if (areaCode[0] === "0" || areaCode[0] === "1") return false;
  if (exchange[0] === "0" || exchange[0] === "1") return false;
  // Block known non-real prefixes (555, 900, 976)
  if (areaCode === "555") return false;
  if (exchange === "555" && tenDigits.slice(6, 10) >= "0100" && tenDigits.slice(6, 10) <= "0199") {
    return false; // 555-01XX are reserved fictional numbers
  }
  return true;
}

/* ── Lead payload validation ──────────────────────────────── */
export function validateLeadPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") return ["Invalid request body"];

  const { name, email, phone, consent_methods } = payload;

  if (!name || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 200)
    errors.push("Name must be 2–200 characters");

  // Email: format check + disposable domain blocklist
  if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    errors.push("Invalid email address");
  else if (isDisposableEmail(email.trim()))
    errors.push("Please use a permanent email address");

  // Phone: valid US number (NANP format)
  if (!phone || typeof phone !== "string" || !isValidUSPhone(phone))
    errors.push("Please enter a valid US phone number");

  if (!consent_methods || typeof consent_methods !== "string" || consent_methods.trim().length === 0)
    errors.push("At least one consent method is required");

  // Validate consent_methods only contains allowed values
  const allowed = new Set(["call", "text", "email"]);
  const methods = consent_methods ? consent_methods.split(",").map(m => m.trim()) : [];
  if (methods.some(m => !allowed.has(m)))
    errors.push("Invalid consent method");

  return errors;
}

function money(n) {
  return Math.round(n).toLocaleString("en-US");
}

function annualAt(monthly, yearsFromNow) {
  return monthly * 12 * Math.pow(1.065, yearsFromNow);
}

function cumulative(monthly, years) {
  let total = 0;
  for (let y = 0; y < years; y++) total += annualAt(monthly, y);
  return total;
}

function systemSizeHint(squareFootage, bill) {
  const sqftKw = {
    "Under 1,200 sq ft": [4, 6],
    "1,200–1,800 sq ft": [6, 8],
    "1,800–2,400 sq ft": [7, 10],
    "2,400–3,200 sq ft": [9, 12],
    "3,200+ sq ft": [11, 15],
  };
  const [low, high] = sqftKw[squareFootage] || [6, 10];
  const billBump = bill >= 300 ? 1 : 0;
  return {
    kwLow: low + billBump,
    kwHigh: high + billBump,
    kwhLow: bill >= 300 ? 20 : 13,
    kwhHigh: bill >= 400 ? 40 : 27,
  };
}

/**
 * Deterministic fallback report used when the AI call fails.
 * Uses the same homeowner inputs and the same reference figures as the prompt.
 */
export function buildDeterministicReport({ zipCode, monthlyBill, squareFootage, homeAge, solarStatus, frustrations }) {
  const zip = sanitize(zipCode).trim();
  const bill = Math.max(1, Math.min(9999, Number(monthlyBill) || 260));
  const inEC = ENERGY_COMMUNITY_ZIPS.has(zip);
  const year1 = annualAt(bill, 0);
  const year5 = annualAt(bill, 5);
  const year10 = annualAt(bill, 10);
  const year25 = annualAt(bill, 25);
  const total25 = cumulative(bill, 25);
  const lockedLow = Math.round(bill * 0.70);
  const lockedHigh = Math.round(bill * 0.75);
  const size = systemSizeHint(squareFootage, bill);
  const frustrationList = Array.isArray(frustrations) ? frustrations.map(f => sanitize(f)) : [];
  const olderHome = homeAge === "Built before 1980" || homeAge === "1980–2000";
  const hasSolarNoBattery = solarStatus === "Yes — without battery";
  const considering = solarStatus === "Considering it";
  const hasBattery = solarStatus === "Yes — with battery";

  const frustrationNotes = [];
  if (frustrationList.includes("I have solar but it's not saving what I was told")) {
    frustrationNotes.push("You already have solar and the savings have not matched what you were told. That usually comes down to system size, export credits after NEM 3.0, or missing battery coverage during the 4–9 PM peak.");
  }
  if (frustrationList.includes("I've looked into solar but it's confusing")) {
    frustrationNotes.push("If solar has felt confusing, that is a reasonable reaction. Rate plans, export credits, and financing terms changed after April 2023, and quotes often skip those details.");
  }
  if (frustrationList.includes("The grid feels unreliable")) {
    frustrationNotes.push("If the grid feels unreliable, a battery is the part of the system that can keep selected loads running when PG&E power is out.");
  }
  if (frustrationList.includes("I can't stay comfortable without a huge bill")) {
    frustrationNotes.push("Staying comfortable in Fresno heat without a huge bill is the core design problem: cooling load is high, and peak-hour rates make evening usage expensive.");
  }
  if (frustrationList.includes("I just want predictable bills")) {
    frustrationNotes.push("Predictable bills are hard on PG&E because the rate itself keeps moving. A locked monthly payment is the usual way homeowners try to cap that.");
  }
  if (frustrationList.includes("The cost keeps going up")) {
    frustrationNotes.push("If the main frustration is that the cost keeps going up, the 6.5% historical increase is the number to watch, because it compounds every year you stay fully on PG&E.");
  }

  return `## Your PG&E Reality
Your average summer bill of **$${money(bill)}/month** is about **$${money(year1)}** this year. At PG&E's historical **6.5%** annual rate increase, that annual cost is projected at **$${money(year5)}** in year 5, **$${money(year10)}** in year 10, and **$${money(year25)}** in year 25.

Over 25 years, the projected PG&E spend is **$${money(total25)}**. Fresno's average is **$3,123/year** — highest electricity cost of any US city — and summer AC is a survival load, not a luxury.

${bill > 300 ? `A **$${money(bill)}** summer bill is significantly above that Fresno average, so the 25-year total grows even faster.` : `Even a bill near the local average compounds sharply once the 6.5% increases stack up.`} ${olderHome ? `A home ${homeAge.toLowerCase()} often has older insulation and windows, which amplifies cooling costs.` : `Home age still matters, but the rate path is the larger driver of the 25-year total.`}

PG&E's **$24/month** base service charge starting March 2026 hits everyone regardless of usage. Bundled residential rates are about **$0.41/kWh** in this 2026 reference set.

## Why Solar Works For Some Fresno Homeowners And Not Others
Neighbors who installed before April 2023 are often on NEM 2.0, which paid much stronger export credits. NEM 3.0, effective April 2023, reduced solar export credits by about **75%**. That is why two houses on the same street can have very different solar results.

Under NEM 3.0, solar-only systems without a battery are significantly less financially effective. Battery attachment rates jumped from **11%** to nearly **70%** after the rule change, because peak hours from 4–9 PM now dominate the bill.

${hasSolarNoBattery ? "Your current system is solar without a battery, which is the configuration most exposed to the NEM 3.0 export-credit cut." : ""} ${hasBattery ? "You already have solar with a battery, so the remaining questions are whether the system was sized to your actual usage and whether the battery covers peak hours." : ""} ${considering ? "If you are still considering solar, the design question is no longer panels alone — it is panels plus enough battery for evening peak." : ""} ${solarStatus === "No solar" ? "With no solar today, you are fully exposed to PG&E's rate path and the new base service charge." : ""}

Salespeople sometimes undersize systems to win on price rather than cover actual usage. True-up surprises usually show up after the first full year, not on the proposal.

${frustrationNotes.join("\n\n")}

## What A Properly Designed System Would Look Like For Your Home
For a **${sanitize(squareFootage)}** home with a **$${money(bill)}/month** summer bill, a rough estimated range is **${size.kwLow}–${size.kwHigh} kW** of panels and **${size.kwhLow}–${size.kwhHigh} kWh** of battery. These figures are estimates, not a roof design.

A properly sized solar + battery system with correct financing can lock in a monthly payment about **25–30%** below the current PG&E bill, or roughly **$${money(lockedLow)}–$${money(lockedHigh)}/month**. The PG&E bill is projected to rise every year; a locked payment stays flat for 25 years. With this structure, you own the equipment from day one.

${inEC
    ? `Zip code **${zip}** is on the IRS-designated energy community list used by this report. That designation can add **+10%** to the tax credit (total up to **40%**), and enhanced financing terms can be passed through.`
    : `Zip code **${zip}** is not on the confirmed energy community list used by this report. Nearby areas may qualify, and it is worth a quick check without overpromising.`}

The federal **30%** residential solar tax credit expired Dec 31, 2025. In 2026, the federal tax credit is available only through leases and PPAs, and only for projects that start construction by July 4, 2026 or are finished by the end of 2027. Do not treat any of these figures as a quote.

## What Happens Next
The next step is to run actual numbers on your specific roof, usage pattern, and rate plan. A 15-minute conversation with someone who designs based on engineering, not sales quotas, is enough to see whether the estimated range holds for your house.

There is no obligation and no commitment — just your real numbers. If the projected 25-year PG&E total is the figure you want to pressure-test, that conversation is where the roof-level math starts.`;
}
