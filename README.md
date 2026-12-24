# Invoice Due-Date Calculator

Work out when an invoice actually falls due: Net 30 (or any term) counted
in calendar days or business days, skipping weekends and holidays, with
the reasoning shown step by step.

It runs entirely in your browser. There is no account, no server, no
analytics, and nothing is stored anywhere: no invoice details, no client
names, no amounts. Reloading the page clears the form.

## What it does

- Enter an issue date and a term: calendar days ("Net 30") or business
  days only. A term of 0 means due on receipt.
- If a calendar-day result lands on a weekend or a holiday, move it to
  the next business day, the previous business day, or leave it, as your
  terms say.
- US federal holidays can be treated as non-business days, and you can
  add your own closed days (company holidays, local holidays), one per
  line.
- Optional early-payment discount date, for terms like "2/10 Net 30".
- The result shows the due date, its weekday, how many calendar and
  business days elapsed, and a plain-language trail of what was skipped
  or rolled, so the answer can be checked by hand.

## Use it locally

No build step and no dependencies. Because the page uses JavaScript
modules, serve the folder rather than opening the file directly:

```sh
npm start
# or: python3 -m http.server 8000
```

Then open <http://localhost:8000>. Any static file host works too.

## Library use

The core logic in `src/due-date.js` is pure functions with no DOM or
storage, and can be imported from Node or another page:

```js
import { calculateDueDate, usFederalHolidays } from "./src/due-date.js";

calculateDueDate("2026-11-19", { days: 30 });
// dueDate "2026-12-21": +30 calendar days lands on a Saturday,
// so it rolls forward to the Monday.
```

## Tests

```sh
npm test        # weekend/holiday skipping, rolls, leap years, federal holidays
npm run check   # syntax-check both source files, then run the tests
```

## Limits, honestly

- US federal holidays are listed on their statutory calendar dates.
  Observed shifts (a Friday or Monday off when a holiday falls on a
  weekend) are not applied, because banks and employers differ: add the
  day you actually close to the custom list.
- Holiday calendars for other countries are not built in; use the custom
  list for them.
- This is date arithmetic, not legal or financial advice. Your contract
  terms decide what counts as a business day and how a due date that
  falls on a holiday is handled.

## License and authorship

MIT — see [LICENSE](LICENSE).

Built by Kshitiz Bhandari with AI assistance from Muse (Meta's personal AI
agent). The idea, scope, and review are his; Muse wrote the code and tests
under his direction.
