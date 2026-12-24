// Core invoice due-date logic. Pure functions only: no DOM, no storage,
// no network, so the same code runs in the browser and under `node --test`.
//
// All dates are ISO calendar dates ("YYYY-MM-DD") handled in UTC, so a
// result never shifts by a day because of the reader's timezone.
// No invoice, client, or amount data is stored anywhere by this module.

// ---------- Basic date helpers ----------

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseISODate(text) {
  const value = String(text ?? "").trim();
  const match = ISO_RE.exec(value);
  if (!match) throw new Error(`Invalid date "${text}". Use YYYY-MM-DD.`);
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    throw new Error(`Invalid date "${text}". That day does not exist.`);
  }
  return date;
}

export function toISODate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addCalendarDays(iso, days) {
  if (!Number.isInteger(days)) throw new Error("Days must be a whole number.");
  const date = parseISODate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toISODate(date);
}

const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

export function weekdayName(iso) {
  return WEEKDAY_NAMES[parseISODate(iso).getUTCDay()];
}

export function isWeekend(iso) {
  const day = parseISODate(iso).getUTCDay();
  return day === 0 || day === 6;
}

// ---------- Holidays ----------

/** Normalise any iterable of ISO dates into a Set, validating each one. */
export function holidaySet(holidays = []) {
  const set = new Set();
  for (const h of holidays) {
    set.add(toISODate(parseISODate(h)));
  }
  return set;
}

export function isHoliday(iso, holidays = []) {
  const set = holidays instanceof Set ? holidays : holidaySet(holidays);
  return set.has(toISODate(parseISODate(iso)));
}

export function isBusinessDay(iso, holidays = []) {
  return !isWeekend(iso) && !isHoliday(iso, holidays);
}

function nthWeekdayOfMonth(year, month, weekday, n) {
  // month is 1-12, weekday 0=Sunday..6=Saturday
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return toISODate(new Date(Date.UTC(year, month - 1, 1 + offset + (n - 1) * 7)));
}

function lastWeekdayOfMonth(year, month, weekday) {
  // Date.UTC(year, month, 0) is the last day of the 1-indexed `month`.
  const last = new Date(Date.UTC(year, month, 0));
  const offset = (last.getUTCDay() - weekday + 7) % 7;
  return toISODate(
    new Date(Date.UTC(year, last.getUTCMonth(), last.getUTCDate() - offset)),
  );
}

/**
 * US federal holidays for a year, on their statutory calendar dates.
 * Observed/in-lieu-of shifts (for example when a holiday falls on a
 * weekend and a federal office closes on the Friday or Monday) are NOT
 * applied: employers and banks differ, so callers who need an observed
 * date should add it to their own holiday list.
 */
export function usFederalHolidays(year) {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new Error("Year must be a whole number between 1900 and 2200.");
  }
  const fixed = (month, day) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return [
    { name: "New Year's Day", date: fixed(1, 1) },
    { name: "Birthday of Martin Luther King, Jr.", date: nthWeekdayOfMonth(year, 1, 1, 3) },
    { name: "Washington's Birthday", date: nthWeekdayOfMonth(year, 2, 1, 3) },
    { name: "Memorial Day", date: lastWeekdayOfMonth(year, 5, 1) },
    { name: "Juneteenth National Independence Day", date: fixed(6, 19) },
    { name: "Independence Day", date: fixed(7, 4) },
    { name: "Labor Day", date: nthWeekdayOfMonth(year, 9, 1, 1) },
    { name: "Columbus Day", date: nthWeekdayOfMonth(year, 10, 1, 2) },
    { name: "Veterans Day", date: fixed(11, 11) },
    { name: "Thanksgiving Day", date: nthWeekdayOfMonth(year, 11, 4, 4) },
    { name: "Christmas Day", date: fixed(12, 25) },
  ];
}

// ---------- Due-date calculation ----------

function validateDays(days, label) {
  if (!Number.isInteger(days) || days < 0 || days > 3650) {
    throw new Error(`${label} must be a whole number between 0 and 3650.`);
  }
}

/** Move a date to the next business day (itself if it already is one). */
export function rollForward(iso, holidays = []) {
  const set = holidaySet(holidays);
  let cur = toISODate(parseISODate(iso));
  while (!isBusinessDay(cur, set)) cur = addCalendarDays(cur, 1);
  return cur;
}

/** Move a date to the previous business day (itself if it already is one). */
export function rollBackward(iso, holidays = []) {
  const set = holidaySet(holidays);
  let cur = toISODate(parseISODate(iso));
  while (!isBusinessDay(cur, set)) cur = addCalendarDays(cur, -1);
  return cur;
}

/**
 * Add business days to a date. The start date itself is never counted:
 * adding 1 business day to a Friday gives the following Monday (or the
 * Tuesday, if that Monday is a holiday).
 */
export function addBusinessDays(iso, days, holidays = []) {
  validateDays(days, "Business days");
  const set = holidaySet(holidays);
  let cur = toISODate(parseISODate(iso));
  let remaining = days;
  while (remaining > 0) {
    cur = addCalendarDays(cur, 1);
    if (isBusinessDay(cur, set)) remaining -= 1;
  }
  return cur;
}

/**
 * Calculate an invoice due date.
 *
 * options:
 *   days        term length, e.g. 30 for "Net 30" (0 = due on receipt)
 *   unit        "calendar" (default) or "business"
 *   holidays    iterable of ISO dates treated as non-business days
 *   adjust      when a calendar-day result lands on a weekend/holiday:
 *               "next" (default), "previous", or "none"
 *               (ignored for business-day terms, which never land there)
 *   discountDays  optional early-payment discount term, e.g. 10 for
 *               "2/10 Net 30"; counted in the same unit, never adjusted
 *
 * Returns { dueDate, weekday, calendarDaysElapsed, businessDaysCounted,
 *           adjusted, discountDate|null, steps } where steps is a plain
 *           language trail of what was skipped or rolled, for display.
 */
export function calculateDueDate(issueISO, options = {}) {
  const {
    days,
    unit = "calendar",
    holidays = [],
    adjust = "next",
    discountDays = null,
  } = options;
  validateDays(days, "Term days");
  if (unit !== "calendar" && unit !== "business") {
    throw new Error('Unit must be "calendar" or "business".');
  }
  if (!["next", "previous", "none"].includes(adjust)) {
    throw new Error('Adjust must be "next", "previous", or "none".');
  }
  if (discountDays !== null) validateDays(discountDays, "Discount days");
  const issue = toISODate(parseISODate(issueISO));
  const set = holidaySet(holidays);
  const steps = [];

  let raw;
  if (unit === "business") {
    raw = addBusinessDays(issue, days, set);
    if (days > 0) {
      steps.push(
        `Counted ${days} business day${days === 1 ? "" : "s"} from ${issue}, ` +
          `skipping weekends and ${set.size} listed holiday${set.size === 1 ? "" : "s"}.`,
      );
    } else {
      steps.push("Due on receipt: the due date is the issue date itself.");
    }
  } else {
    raw = addCalendarDays(issue, days);
    steps.push(`Added ${days} calendar day${days === 1 ? "" : "s"} to ${issue}.`);
  }

  let due = raw;
  let adjusted = false;
  if (unit === "calendar" && adjust !== "none" && !isBusinessDay(raw, set)) {
    due = adjust === "next" ? rollForward(raw, set) : rollBackward(raw, set);
    adjusted = due !== raw;
    if (adjusted) {
      steps.push(
        `${raw} is a ${weekdayName(raw)}${isHoliday(raw, set) ? " and a listed holiday" : ""}, ` +
          `so the due date moves ${adjust === "next" ? "forward" : "back"} to the ` +
          `${adjust === "next" ? "next" : "previous"} business day, ${due}.`,
      );
    }
  } else if (unit === "calendar" && adjust === "none" && !isBusinessDay(raw, set)) {
    steps.push(
      `Note: ${raw} is a ${weekdayName(raw)}${isHoliday(raw, set) ? " and a listed holiday" : ""}, ` +
        `and no adjustment was requested.`,
    );
  }

  // Business days stepped through after the issue date, up to and
  // including the due date (0 when the due date is the issue date).
  let businessCounted = 0;
  {
    const step = due >= issue ? 1 : -1;
    let cur = issue;
    while (cur !== due) {
      cur = addCalendarDays(cur, step);
      if (isBusinessDay(cur, set)) businessCounted += step;
    }
  }

  const discountDate =
    discountDays === null
      ? null
      : unit === "business"
        ? addBusinessDays(issue, discountDays, set)
        : addCalendarDays(issue, discountDays);
  if (discountDate !== null) {
    steps.push(
      `Early-payment discount date: ${discountDate} (${discountDays} ${unit} day${discountDays === 1 ? "" : "s"} from issue, not adjusted).`,
    );
  }

  return {
    issueDate: issue,
    dueDate: due,
    weekday: weekdayName(due),
    calendarDaysElapsed: Math.round(
      (parseISODate(due) - parseISODate(issue)) / 86400000,
    ),
    businessDaysCounted: businessCounted,
    adjusted,
    discountDate,
    steps,
  };
}
