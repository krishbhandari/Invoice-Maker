// Browser wiring for the invoice due-date calculator.
// Nothing entered here is stored or sent anywhere: no localStorage,
// no network calls. Reloading the page clears the form.
import { calculateDueDate, usFederalHolidays } from "./due-date.js";

const $ = (id) => document.getElementById(id);
const form = $("calc-form");
const errorBox = $("error");
const resultBox = $("result");

function customHolidays() {
  return $("custom-holidays")
    .value.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function allHolidays(issueDate) {
  const list = [...customHolidays()];
  if ($("us-holidays").checked && issueDate) {
    const startYear = Number(issueDate.slice(0, 4));
    // A long term can cross into the next year, so include both.
    for (const year of [startYear, startYear + 1]) {
      for (const h of usFederalHolidays(year)) list.push(h.date);
    }
  }
  return list;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  errorBox.hidden = true;
  resultBox.hidden = true;
  try {
    const issueDate = $("issue-date").value;
    const discountRaw = $("discount-days").value.trim();
    const result = calculateDueDate(issueDate, {
      days: Number($("days").value),
      unit: $("unit").value,
      adjust: $("adjust").value,
      holidays: allHolidays(issueDate),
      discountDays: discountRaw === "" ? null : Number(discountRaw),
    });
    $("due-date").textContent =
      `${result.dueDate} (${result.weekday})`;
    $("elapsed").textContent =
      `${result.calendarDaysElapsed} calendar day(s) after issue; ` +
      `${result.businessDaysCounted} business day(s) counted.`;
    $("discount").textContent = result.discountDate
      ? `Discount date: ${result.discountDate}`
      : "";
    $("steps").innerHTML = "";
    for (const step of result.steps) {
      const li = document.createElement("li");
      li.textContent = step;
      $("steps").appendChild(li);
    }
    resultBox.hidden = false;
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.hidden = false;
  }
});

// Default the issue date to today, in the reader's own timezone.
const now = new Date();
$("issue-date").value =
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-` +
  `${String(now.getDate()).padStart(2, "0")}`;
