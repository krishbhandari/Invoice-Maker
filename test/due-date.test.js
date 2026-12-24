import assert from "node:assert/strict";
import test from "node:test";

import {
  addBusinessDays,
  addCalendarDays,
  calculateDueDate,
  isBusinessDay,
  parseISODate,
  rollBackward,
  rollForward,
  toISODate,
  usFederalHolidays,
  weekdayName,
} from "../src/due-date.js";

test("dates parse strictly and round-trip", () => {
  assert.equal(toISODate(parseISODate("2026-02-28")), "2026-02-28");
  assert.throws(() => parseISODate("2026-02-30"), /does not exist/);
  assert.throws(() => parseISODate("12/01/2026"), /YYYY-MM-DD/);
  assert.throws(() => parseISODate(""), /YYYY-MM-DD/);
});

test("calendar arithmetic crosses months, years, and leap day", () => {
  assert.equal(addCalendarDays("2026-01-31", 1), "2026-02-01");
  assert.equal(addCalendarDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addCalendarDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addCalendarDays("2026-02-28", 1), "2026-03-01");
  assert.throws(() => addCalendarDays("2026-01-01", 1.5), /whole number/);
});

test("weekends are not business days", () => {
  // 2026-12-19 is a Saturday, 2026-12-21 a Monday.
  assert.equal(weekdayName("2026-12-19"), "Saturday");
  assert.equal(isBusinessDay("2026-12-19"), false);
  assert.equal(isBusinessDay("2026-12-21"), true);
  assert.equal(isBusinessDay("2026-12-25", ["2026-12-25"]), false);
});

test("business days skip weekends and holidays", () => {
  // Friday 2026-12-18 + 1 business day = Monday 2026-12-21.
  assert.equal(addBusinessDays("2026-12-18", 1), "2026-12-21");
  // If that Monday is a holiday, the next business day is Tuesday.
  assert.equal(addBusinessDays("2026-12-18", 1, ["2026-12-21"]), "2026-12-22");
  assert.equal(addBusinessDays("2026-12-18", 0), "2026-12-18");
  // No holiday list was given, so Friday 2026-12-25 counts as a business day.
  assert.equal(addBusinessDays("2026-12-18", 5), "2026-12-25");
  assert.throws(() => addBusinessDays("2026-12-18", -1), /between 0 and 3650/);
});

test("rolls move to the nearest business day in the right direction", () => {
  assert.equal(rollForward("2026-12-19"), "2026-12-21");
  assert.equal(rollBackward("2026-12-20"), "2026-12-18");
  assert.equal(rollForward("2026-12-21"), "2026-12-21");
  // Christmas 2026 is a Friday; rolling forward over it plus the weekend.
  assert.equal(rollForward("2026-12-25", ["2026-12-25"]), "2026-12-28");
});

test("Net 30 in calendar days, adjusted forward off a weekend", () => {
  // Issued Thursday 2026-11-19; +30 calendar days = Saturday 2026-12-19.
  const r = calculateDueDate("2026-11-19", { days: 30 });
  assert.equal(r.dueDate, "2026-12-21");
  assert.equal(r.weekday, "Monday");
  assert.equal(r.adjusted, true);
  assert.equal(r.calendarDaysElapsed, 32);
});

test("adjust none and previous behave as named", () => {
  const none = calculateDueDate("2026-11-19", { days: 30, adjust: "none" });
  assert.equal(none.dueDate, "2026-12-19");
  assert.equal(none.adjusted, false);
  const prev = calculateDueDate("2026-11-19", { days: 30, adjust: "previous" });
  assert.equal(prev.dueDate, "2026-12-18");
  assert.equal(prev.adjusted, true);
});

test("a holiday on the raw due date also triggers adjustment", () => {
  // Issued 2026-11-25; +30 days = Friday 2026-12-25 (Christmas, listed).
  const r = calculateDueDate("2026-11-25", {
    days: 30,
    holidays: ["2026-12-25"],
  });
  assert.equal(r.dueDate, "2026-12-28");
  assert.match(r.steps.join(" "), /listed holiday/);
});

test("business-day terms never land on a weekend or holiday", () => {
  const r = calculateDueDate("2026-12-18", {
    days: 10,
    unit: "business",
    holidays: ["2026-12-25", "2027-01-01"],
  });
  assert.equal(r.dueDate, "2027-01-05");
  assert.equal(r.businessDaysCounted, 10);
  assert.equal(r.adjusted, false);
});

test("due on receipt is the issue date", () => {
  const r = calculateDueDate("2026-12-15", { days: 0 });
  assert.equal(r.dueDate, "2026-12-15");
  assert.equal(r.calendarDaysElapsed, 0);
});

test("early-payment discount date (2/10 Net 30)", () => {
  const r = calculateDueDate("2026-12-01", { days: 30, discountDays: 10 });
  assert.equal(r.discountDate, "2026-12-11");
  assert.equal(r.dueDate, "2026-12-31");
  assert.throws(
    () => calculateDueDate("2026-12-01", { days: 30, discountDays: -1 }),
    /Discount days/,
  );
});

test("US federal holidays match known 2026 and 2027 dates", () => {
  const byName = (year) =>
    Object.fromEntries(usFederalHolidays(year).map((h) => [h.name, h.date]));
  const h2026 = byName(2026);
  assert.equal(h2026["Thanksgiving Day"], "2026-11-26");
  assert.equal(h2026["Memorial Day"], "2026-05-25");
  assert.equal(h2026["Christmas Day"], "2026-12-25");
  const h2027 = byName(2027);
  assert.equal(h2027["Birthday of Martin Luther King, Jr."], "2027-01-18");
  assert.equal(h2027["Labor Day"], "2027-09-06");
  assert.equal(usFederalHolidays(2027).length, 11);
  // Every generated holiday is a real date in its own year.
  for (const h of usFederalHolidays(2027)) {
    assert.equal(toISODate(parseISODate(h.date)), h.date);
    assert.ok(h.date.startsWith("2027-"));
  }
});

test("invalid inputs are rejected, not guessed", () => {
  assert.throws(() => calculateDueDate("2026-13-01", { days: 30 }), /does not exist/);
  assert.throws(() => calculateDueDate("2026-12-01", { days: -5 }), /Term days/);
  assert.throws(() => calculateDueDate("2026-12-01", {}), /Term days/);
  assert.throws(
    () => calculateDueDate("2026-12-01", { days: 30, unit: "weeks" }),
    /Unit must be/,
  );
  assert.throws(
    () => calculateDueDate("2026-12-01", { days: 30, holidays: ["soon"] }),
    /YYYY-MM-DD/,
  );
});
