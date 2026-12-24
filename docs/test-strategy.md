# EventHub — Booking Management Test Strategy

Generated: 2026-03-06 · Revised: 2026-11-27
Input: `docs/test-scenarios.md` (85 scenarios: TC-001–009, 100–114, 200–211, 300–315, 400–415, 500–516)
Scope: Booking management — list, detail, cancel, clear all, refund eligibility, FIFO limits, booking-side validation and security

---

## 1. Layer Distribution Summary

| Layer | TC Count | Focus | Approx. Run Time |
|---|---|---|---|
| **Unit** | 5 | Pure functions: `randomRef`, `generateUniqueRef`, price calculation | < 1s |
| **API / Integration** | 44 | Endpoint contracts, validation, auth/ownership, FIFO, seat accounting, DB side-effects | 1–2 min (FIFO setup needs 9–10 POSTs per test) |
| **Component** (UI-isolated) | 25 | Single-page rendering and UI state with all `/api/**` mocked via `page.route()` | 1–1.5 min (refund tests carry the 4s timer) |
| **E2E** | 11 TCs → **8 test()s** | Critical multi-page journeys, real cross-user session, cache/navigation | 1.5–2 min |
| **Total** | **85** | | ~4–5 min |

**Target shape**: API-heavy pyramid (Unit 5 → API 44 → Component 25 → E2E 11). Booking management is mostly backend business logic, so the API layer is deliberately the widest. Unit is narrow because only three pure functions exist today. §6 lists the refactors that would move more tests down to Unit.

**Current shape (existing tests)**: 6 E2E, 0 API, 0 Component, 0 Unit. That is an **ice cream cone**; see §4.

> Each TC has one **primary** layer, which is what the counts above use. Critical rules also get secondary layers for defense-in-depth (§5).

---

## 2. Layer Assignments

### 2.1 Unit Tests — 5
_Criteria: pure function, no I/O. Source: `backend/src/services/bookingService.js`_

| TC | Title | Function Under Test | Location |
|---|---|---|---|
| TC-102 | Ref prefix = uppercase first char of event title; format `X-[A-Z0-9]{6}` | `randomRef(eventTitle)` | `bookingService.js:11` |
| TC-408 | Title starting with a digit or lowercase → prefix is that char uppercased | `randomRef('100 Days')`, `randomRef('holi')` | `bookingService.js:12` |
| TC-405 | Collision retry: returns first free ref; after 10 collisions falls back to `X-<base36 timestamp>` | `generateUniqueRef` with stubbed `bookingRepository.findByRef` | `bookingService.js:21–31` |
| TC-106 | `totalPrice = price × quantity` | price expression | `bookingService.js:99` |
| TC-415 | Decimal price (99.99 × 3) has no float drift | price expression | `bookingService.js:99` |

**Prerequisite**: `randomRef` and `generateUniqueRef` are not exported (`module.exports = bookingService`, line 139), and the price is an inline expression. Before unit tests can run, export them (e.g. `module.exports._internal = { randomRef, generateUniqueRef }`) and extract `calculateTotalPrice(price, qty)`. No unit runner is installed; use Node's built-in `node:test` so no dependencies are added. **TC-415 is expected to fail** (`parseFloat('99.99') * 3 = 299.96999999999997`), which is a real finding.

---

### 2.2 API / Integration Tests — 44
_Criteria: backend business rule, API contract, or DB state. Playwright `request` fixture, token from `POST /api/auth/login`. Sources: `bookingController.js`, `bookingService.js`, `bookingValidator.js`, `authMiddleware.js`_

#### Contracts & queries
| TC | Title | Endpoint | Code |
|---|---|---|---|
| TC-007 | Lookup by reference | `GET /api/bookings/ref/:ref` | `getBookingByRef` :61 |
| TC-009 | Filter by `eventId` | `GET /api/bookings?eventId=` | `bookingRepository.findAll` `where.eventId` |
| TC-107 | Pagination shape (`page`, `limit`, `total`, `totalPages`) | `GET /api/bookings` | `getBookings` |
| TC-407 | Page 2 partial results | `GET /api/bookings?page=2&limit=5` | `getBookings` |
| TC-111 | Ordered newest first | `GET /api/bookings` | `orderBy: { createdAt: 'desc' }` |
| TC-403 | qty = 10 accepted, `totalPrice = price × 10` | `POST /api/bookings` | validator `isInt({min:1,max:10})` |
| TC-406 | Clear all with 1 booking → `1 booking(s) cleared` | `DELETE /api/bookings` | `clearAllBookings` :121 |
| TC-411 | Clear all with 0 bookings → `0 booking(s) cleared` | `DELETE /api/bookings` | `clearAllBookings` |

#### Business rules — FIFO & seat accounting
| TC | Title | Code |
|---|---|---|
| TC-100 / TC-400 | 10th booking prunes oldest from a **different** event | `findOldestUserBookingExcludingEvent` :73 |
| TC-101 / TC-401 | All 9 on same event → same-event fallback | `sameEventFallback` :77, :95 |
| TC-114 | Fallback permanently decrements DB `availableSeats` | `eventRepository.decrementSeats` :96 |
| TC-409 | **Failed booking at limit still prunes** (suspected data-loss bug) | prune :71–79 runs before `findById` :82 and seat check :88 |
| TC-410 | Fallback on a static event lowers seats for **other users** | `decrementSeats` on shared row |
| TC-108 | Cancel restores dynamic-event seats | `withPersonalSeats` (eventService) |
| TC-110 | Static-event seats per-user: drop on book, restore on cancel | `withPersonalSeats` applies to all events |
| TC-113 | Clear all restores seats on all affected events | `deleteAllForUser` + computed seats |
| TC-112 | Deleting own event cascades its bookings | Prisma `onDelete: Cascade` |
| TC-302 | Insufficient seats → 400 `Only N seat(s) available…` | `InsufficientSeatsError` :89 |
| TC-413 | Last seats then qty 1 → 400 `Only 0 seat(s)…` (UI half in Component) | :88 |

#### Security
| TC | Title | Expected | Enforcement |
|---|---|---|---|
| TC-201 | Cross-user GET by id | 403 | `getBookingById` :57 |
| TC-202 | Cross-user DELETE by id | 404 (see §3.6) | `cancelBooking` → `findById(id, userId)` |
| TC-206 | Cross-user GET by ref | 403 | `getBookingByRef` :64 |
| TC-207 | Clear all only deletes caller's bookings | B unaffected | `deleteAllForUser(userId)` |
| TC-208 | A's booking doesn't change B's seat count | unchanged | `getBookedQuantitiesForEvents(userId…)` |
| TC-210 | Book another user's private event | 404 | `eventRepository.findById` ownership OR |
| TC-211 | No user/password data in booking payload | absent | `include: { event: true }` only |
| TC-203 / 204 / 205 | No token on list / detail / clear-all | 401 `Unauthorized` | `authMiddleware` |
| TC-209 | Bad, expired or foreign-secret token; non-Bearer scheme | 401 `Invalid or expired token` / `Unauthorized` | `authMiddleware` `jwt.verify` |

#### Negative & validation
| TC | Title | Code |
|---|---|---|
| TC-301 | GET unknown id → 404 | `getBookingById` :56 |
| TC-303 | Unknown `eventId` → 404 | `createBooking` :83 |
| TC-304 | Missing required fields → 400 + `details[]` | `bookingValidator.js` |
| TC-305 / TC-306 | qty 0, −1, 11, `"abc"` → 400 | `isInt({min:1,max:10})` |
| TC-310 | Name < 2, whitespace name, bad email, letters in phone, 9-char phone → 400 | validator chain |
| TC-309 | Phone `"----------"` accepted (**suspected bug**) | `isLength({min:10})` counts chars, not digits |
| TC-307 | Cancel twice → 404 second time | `cancelBooking` :127 |
| TC-314 | Cancel unknown id → 404 | `cancelBooking` |
| TC-313 | Unknown ref → 404 | `getBookingByRef` :63 |
| TC-312 | Non-numeric id `/abc` → 4xx, never 500 | `Number('abc')` → NaN into Prisma |
| TC-414 | `page=abc`, `limit=0`, `page=-1` → defaults or 4xx, never 500 | `Number(x) \|\| default`; negative `skip` |

---

### 2.3 Component Tests — 25
_Criteria: one page/component, UI state only, deterministic data. **No component-testing tool is installed**, so these run as Playwright browser tests with **every `/api/**` call mocked via `page.route()`** and `eventhub_token` seeded in `localStorage` through `page.addInitScript`. The real backend is never hit, so these tests are fast and repeatable._

#### `RefundEligibility` — `frontend/app/bookings/[id]/page.tsx:21`
| TC | Mocked booking | Assertion |
|---|---|---|
| TC-103 | `quantity: 1` | `refund-result` → "Eligible for refund." |
| TC-104 | `quantity: 3` | "Group bookings (3 tickets) are non-refundable" |
| TC-404 | `quantity: 2` (boundary) | ineligible message |
| TC-105 | `quantity: 1` | `refund-spinner` visible immediately, hidden after ~4s (`timeout: 6000`) |
| TC-508 | any | `check-refund-btn` gone once checking; spinner replaced by result |

#### Booking detail — `[id]/page.tsx:91`
| TC | Mock | Assertion |
|---|---|---|
| TC-502 | delayed GET | large spinner shown |
| TC-300 | GET → 404 | "Booking not found" |
| TC-509 (secondary) | GET → 403 | "Access Denied" (not "not found"), `is403` branch :119 |
| TC-505 | booking fixture | breadcrumb shows `bookingRef` |
| TC-514 | booking fixture | all 5 sections, `#<id>`, USD no decimals, `confirmed` badge |
| TC-503 | booking fixture | Cancel → dialog "Cancel this booking?" |
| TC-504 | booking fixture | dismiss dialog → **no DELETE request** (assert with `page.on('request')`) |
| TC-513 | `quantity: 2` | dialog copy includes ref + "2 seat(s)" (detail **and** card variants) |
| TC-315 | DELETE → 500 | error toast, dialog closed, no redirect |

#### Bookings list — `frontend/app/bookings/page.tsx:14`, `components/bookings/BookingCard.jsx`
| TC | Mock | Assertion |
|---|---|---|
| TC-500 | delayed GET | 5 skeleton cards |
| TC-501 | `data: []` | "No bookings yet" + Browse Events |
| TC-308 | GET → 500 | "Couldn't load bookings" |
| TC-515 | 500 then 200 | Retry recovers the list |
| TC-109 | 1 booking | "Clear all bookings" visible |
| TC-507 | slow DELETE | "Clearing…" + disabled |
| TC-511 | `dialog.dismiss()` | no DELETE sent; cards remain |
| TC-510 | `totalPages: 3` | pagination rendered; click → `?page=2` |
| TC-512 | qty 1 & 3 | "1 ticket" / "3 tickets" |

#### Booking form — `frontend/app/events/[id]/page.tsx`
| TC | Mock | Assertion |
|---|---|---|
| TC-311 | event fixture | empty submit / 9-digit phone → inline errors, **no POST** |
| TC-402 | event fixture | qty starts at 1, − disabled |
| TC-412 | `availableSeats: 3` (and 50) | + stops at 3 "(max 3)"; caps at 10 for large events (`maxQty` :81) |
| TC-413 (secondary) | `availableSeats: 0` | `#confirm-booking` disabled, "Sold Out" |

---

### 2.4 E2E Tests — 11 TCs in 8 tests
_Criteria: real multi-page journey through the full stack. Use API for setup (login token → `localStorage`, bookings via `POST /api/bookings`) and UI only for the part under test._

| Test | TCs | Journey | Why it must be E2E |
|---|---|---|---|
| 1 | TC-006, TC-102 (secondary) | Events → Book Now → fill form → confirmation shows ref `X-…` matching title → "View My Bookings" → card present | The core revenue journey; the only full form-to-list check |
| 2 | TC-001 | API-seeded booking → `/bookings` shows card with ref, qty, total | Confirms real API data reaches the list |
| 3 | TC-002, TC-005 | Card "View Details" → detail → "Back to My Bookings" | Multi-page navigation |
| 4 | TC-003, TC-506 | Detail → Cancel → confirm → toast + redirect → card gone | Destructive action, full stack |
| 5 | TC-008 | Cancel from list card → toast, stays on `/bookings`, other card remains | Separate code path (`BookingCard`) from test 4 |
| 6 | TC-004 | 2+ bookings → Clear all → accept native dialog → empty state | Destructive bulk action |
| 7 | TC-200, TC-509 | User A books (API) → User B context opens `/bookings/:id` → "Access Denied" | Needs two real identities; security-critical |
| 8 | TC-516 | Detail → cancel → Back → must show "not found", not stale data | Depends on the real React Query cache plus browser history |

---

## 3. Decision Rationale — Contested Assignments

### 3.1 Refund eligibility (TC-103/104/105/404/508) → Component, not E2E
The rule is entirely client-side: `setTimeout(() => setStatus(quantity === 1 ? 'eligible' : 'ineligible'), 4000)` at `[id]/page.tsx:27`. There is no API, so E2E adds login, a real booking and network flakiness without testing anything more. A mocked booking with `quantity` 1, 2 and 3 covers every branch. *If `isRefundEligible(qty)` is extracted, TC-103/104/404 drop to Unit, and Component keeps only the spinner and text (TC-105/508).*

### 3.2 Validation (TC-304/305/306/309/310) → API; client form (TC-311) → Component
The server validator (`bookingValidator.js`) is the real gate, since a client can bypass the form. Testing it through the UI cannot reach the server checks anyway, because the form's own `validate()` blocks submission first. That is why TC-309 (dash-only phone) **can only be found at the API layer**. TC-311 tests that separate client logic with a mocked event, and it never needs the backend.

### 3.3 FIFO & seat-burn (TC-100/101/114/400/401/409/410) → API only
These need exactly 9 bookings already in place and a check of DB-level side effects (count, which booking was removed, `availableSeats` delta). Ten `POST`s take about 2s, while ten UI bookings would take more than 60s and be flaky. The UI has nothing FIFO-specific to show. **TC-409 and TC-410 are P0/P1 suspected bugs**, so write them as tests that fail now and document the defect, rather than adjusting them to match current behaviour.

### 3.4 Cross-user access (TC-200/201/206/509) → API + Component + E2E
This is the most important security rule, so it is tested three ways. API (201/206) proves the server enforces it. Component (509) proves the 403 → "Access Denied" branch renders, with no second account needed. One E2E (200) proves that two real accounts and tokens behave correctly together.

### 3.5 Quantity stepper (TC-402/403/412) → split Component + API
The previous strategy put 402/403 at E2E. The stepper's limits come from `maxQty = Math.min(10, availableSeats)`, which depends only on the event returned by the GET, so a mocked event covers it at Component level. Whether the server accepts qty 1 or 10 is a separate question, answered by an API POST (TC-403).

### 3.6 TC-202 cross-user DELETE → expect **404**, not 403
`cancelBooking` looks up the booking with `findById(id, userId)`, which already filters by owner. Another user's booking therefore comes back as null and returns `NotFoundError`, so the `ForbiddenError` at :129 can never be reached. Assert 404, and also check the booking still exists for User A. This doesn't reveal whether the booking exists, which is acceptable, but it differs from GET (403). Raise the inconsistency with the team rather than hiding it.

### 3.7 TC-516 stale cache → E2E, not Component
The suspected defect is that `useCancelBooking` invalidates `['bookings']` but not `['booking', id]`. Reproducing it needs real router history plus the cache surviving a client-side navigation. Mocking would mean rebuilding that exact interaction, so a single real E2E test is cheaper and more convincing.

### 3.8 TC-110 static-event seats → API, and flag doc vs code
The domain doc says static `availableSeats` is a fixed DB field, but `withPersonalSeats` adjusts it per user for **all** events. The test follows the code. If the team decides the doc is correct, change the test's expected result.

---

## 4. Anti-Patterns Found in Existing Tests (`tests/booking-management.spec.js`)

| # | Anti-pattern | Where | Fix |
|---|---|---|---|
| 1 | **Ice cream cone**: all 6 tests are E2E; no API, Component or Unit tests exist | whole suite | Build the 44 API and 25 Component tests; keep E2E at 8 |
| 2 | Booking ref rule (pure logic) tested only at E2E | `TC-102` test, line 156 | Unit test on `randomRef` plus an API assertion; keep the E2E check only inside journey test 1 |
| 3 | UI-driven setup in every test: login form plus a full booking form, ~10–15s each | `login()` :9, `bookEvent()` :23, used by every test | Log in via `POST /api/auth/login` → `addInitScript` sets `eventhub_token`; seed bookings with `POST /api/bookings` |
| 4 | Hardcoded `BASE_URL` even though `playwright.config.ts` already sets `baseURL` | line 3, every `goto` | Use relative paths: `page.goto('/bookings')` |
| 5 | CSS-class / utility-class locators even though IDs or test IDs exist | `span.font-mono.font-bold` :102, `.confirm-booking-btn` :43, `.booking-ref` :46 | `#confirm-booking`, scope to the breadcrumb `nav` with `getByText(bookingRef)`; ask for a `data-testid` on the confirmation ref |
| 6 | Conditional setup with a check that doesn't wait (`isVisible().catch`) | `clearBookings()` :57 | Replace with `DELETE /api/bookings` via `request`; it is deterministic and happens before navigation |
| 7 | All tests share one account and wipe its bookings; safe only because `fullyParallel: false` | every test calls `clearBookings` | Keep serial for this account, or register a fresh user per worker (`POST /api/auth/register`) |
| 8 | TC-004 clears just 1 booking, so it can't tell "clear all" from "delete one" | line 202 | Seed 2+ bookings across 2 events |
| 9 | `console.log` noise in tests | :49, :167 | Remove; use `test.info().annotations` if needed |
| 10 | Mislabeled section comment (`// TC-006` above the TC-102 test) | line 155 | Fix the comment |

Good practices already present, worth keeping: `getByTestId('booking-card').filter({ hasText: bookingRef })` to scope to the test's own data, web-first `expect` with no `waitForTimeout`, and `page.once('dialog')` registered before the click.

---

## 5. Defense-in-Depth Coverage Map

| Rule | Unit | API | Component | E2E |
|---|---|---|---|---|
| Ref prefix = title first char | TC-102, 408 | TC-102 (on POST response) | — | Test 1 |
| Ref uniqueness | TC-405 | — | — | — |
| totalPrice = price × qty | TC-106, 415 | TC-403, 415 | TC-514 (formatting) | Test 2 |
| Cross-user isolation | — | TC-201, 202, 206, 207, 208, 210 | TC-509 | Test 7 |
| Auth required | — | TC-203–205, 209 | — | — |
| FIFO at 9 bookings | — | TC-100, 101, 400, 401, 409, 410, 114 | — | — (see §3.3) |
| Seats drop/restore | — | TC-108, 110, 113, 302, 413 | TC-412, 413 | Test 4 (card gone) |
| Refund: qty 1 eligible, >1 not | (after extraction) | — | TC-103, 104, 404, 105 | — |
| Cancel is destructive & confirmed | — | TC-307, 314 | TC-503, 504, 315 | Tests 4, 5 |
| Clear all scope | — | TC-207, 406, 411, 113 | TC-507, 511 | Test 6 |
| Booking input validation | — | TC-304–306, 309, 310 | TC-311 | — |

Gap: there is no E2E for FIFO. That is intentional. The rule has no UI of its own, and the API tests check it more precisely.

---

## 6. Implementation Priority Order

**Tier 0 — prerequisites (small source changes)**
- Export `randomRef` / `generateUniqueRef`; extract `calculateTotalPrice`; optionally `isRefundEligible(qty)`.
- Shared fixtures: `apiLogin(request, user)` → token; `seedBooking(request, token, eventId, qty)`; `authedPage` fixture that sets `eventhub_token` via `addInitScript`.
- Mock fixtures for Component tests: `bookingFixture({ quantity, status })`, `eventFixture({ availableSeats })`.

**Tier 1 — P0 (block release)**
- API: TC-201, 202, 206, 207, 210, 203–205, 209, 302, 409
- Unit: TC-102
- Component: TC-509
- E2E: tests 1, 4, 6, 7

**Tier 2 — P1 (every PR)**
- API: TC-100, 101, 114, 400, 401, 410, 108, 110, 113, 112, 304–306, 309, 310, 403
- Unit: TC-106, 405
- Component: TC-103, 104, 105, 404, 311, 412, 413, 503, 511
- E2E: tests 2, 3, 5

**Tier 3 — P2/P3 (nightly)**
- API: TC-007, 009, 107, 407, 111, 406, 411, 301, 303, 307, 312–314, 414, 208, 211
- Unit: TC-408, 415
- Component: TC-500–502, 504, 505, 507, 508, 510, 512–515, 300, 308, 315, 109, 402
- E2E: test 8 (TC-516)

**Expected-to-fail on the current code** (write them, mark them `test.fail()` with a defect note, and don't change the assertions to make them pass): TC-409, TC-410, TC-309, TC-415, TC-516, and possibly TC-312 / TC-414.
> `playwright.config.ts` points `baseURL` at the hosted site (`eventhub.rahulshettyacademy.com`). The suspected bugs above were found in the **local** source; check that the deployed build matches before filing defects.

---

## 7. Source File Map for Test Generation

| Layer | Test File | Runner | Key Source Files |
|---|---|---|---|
| Unit | `tests/unit/bookingService.unit.test.js` | `node --test` (keep out of Playwright `testDir` matching: Playwright only picks up `*.spec.js`) | `backend/src/services/bookingService.js` |
| API | `tests/api/bookings.api.spec.js` | Playwright `request` | `backend/src/routes/bookingRoutes.js`, `controllers/bookingController.js`, `services/bookingService.js`, `validators/bookingValidator.js`, `middleware/authMiddleware.js` |
| Component | `tests/component/booking-ui.spec.js` | Playwright + `page.route('**/api/**')` | `frontend/app/bookings/page.tsx`, `frontend/app/bookings/[id]/page.tsx`, `frontend/components/bookings/BookingCard.jsx`, `frontend/app/events/[id]/page.tsx` |
| E2E | `tests/booking-management.spec.js` (refactor per §4) | Playwright | Full stack; accounts `rahulshetty1@gmail.com` (User A) and `rahulshetty1@yahoo.com` (User B), password `Magiclife1!` |
