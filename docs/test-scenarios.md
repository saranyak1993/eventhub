# EventHub — Booking Management Test Scenarios

Generated: 2026-03-06 · Updated: 2026-11-27 (added TC-008–009, 110–114, 207–211, 309–315, 409–415, 511–516)
Scope: Booking Management (Flow 4 — View, Cancel, Clear, Refund Eligibility)

---

## Happy Path

### TC-001: View bookings list with existing bookings
**Category**: Happy Path
**Priority**: P0
**Preconditions**: User is logged in; user has at least one confirmed booking
**Steps**:
1. Navigate to `/bookings`
2. Observe the list of booking cards rendered
**Expected Results**: Each booking card displays booking reference, event name, quantity, total price, and "View Details" link
**Business Rule**: Flow 4 — Manage Bookings
**Suggested Layer**: E2E

---

### TC-002: View single booking detail page
**Category**: Happy Path
**Priority**: P0
**Preconditions**: User is logged in; user has at least one confirmed booking
**Steps**:
1. Navigate to `/bookings`
2. Click "View Details" on any booking card
3. Observe the booking detail page at `/bookings/:id`
**Expected Results**: Page shows event details (title, date, venue, city, category), customer details (name, email, phone), payment summary (quantity, price per ticket, total paid), booking reference in breadcrumb and header, booking ID, and "Check eligibility for refund?" link
**Business Rule**: Booking model fields; Flow 4
**Suggested Layer**: E2E

---

### TC-003: Cancel a single booking from the detail page
**Category**: Happy Path
**Priority**: P0
**Preconditions**: User is logged in; user has at least one confirmed booking
**Steps**:
1. Navigate to `/bookings/:id`
2. Click "Cancel Booking" button
3. Confirm in the dialog by clicking "Yes, cancel it"
4. Observe redirect and bookings list
**Expected Results**: Success toast "Booking cancelled successfully" appears; user is redirected to `/bookings`; cancelled booking no longer appears in the list
**Business Rule**: Booking cancellation deletes the record; seats released for dynamic events
**Suggested Layer**: E2E

---

### TC-004: Clear all bookings from the bookings list page
**Category**: Happy Path
**Priority**: P0
**Preconditions**: User is logged in; user has at least one booking
**Steps**:
1. Navigate to `/bookings`
2. Click "Clear all bookings" link
3. Confirm the browser confirm dialog
4. Observe the page after clearing
**Expected Results**: All bookings are removed; page shows empty state "No bookings yet" with "Browse Events" button
**Business Rule**: `DELETE /api/bookings` clears all user bookings; `clearAllBookings` service method
**Suggested Layer**: E2E

---

### TC-005: Navigate back to bookings list from detail page
**Category**: Happy Path
**Priority**: P2
**Preconditions**: User is on a booking detail page
**Steps**:
1. Click "← Back to My Bookings" button at bottom of detail page
**Expected Results**: User is navigated to `/bookings`
**Business Rule**: UI navigation flow
**Suggested Layer**: E2E

---

### TC-006: Navigate to bookings via "View My Bookings" after completing a booking
**Category**: Happy Path
**Priority**: P1
**Preconditions**: User just completed a booking (confirmation card shown)
**Steps**:
1. After booking confirmation, click "View My Bookings" link
2. Observe the bookings page
**Expected Results**: User lands on `/bookings` and the newly created booking appears in the list
**Business Rule**: Flow 3 → Flow 4 navigation
**Suggested Layer**: E2E

---

### TC-007: Lookup booking by reference via API
**Category**: Happy Path
**Priority**: P1
**Preconditions**: User is authenticated; user has a booking with known `bookingRef`
**Steps**:
1. Send `GET /api/bookings/ref/:ref` with valid JWT and own booking ref
**Expected Results**: 200 response with full booking data including nested event
**Business Rule**: `GET /api/bookings/ref/:ref` endpoint
**Suggested Layer**: API

---

### TC-008: Cancel a booking directly from the bookings list card
**Category**: Happy Path
**Priority**: P1
**Preconditions**: User is logged in with at least 2 bookings
**Steps**:
1. Navigate to `/bookings`
2. Click `[data-testid="cancel-booking-btn"]` on the first booking card
3. Confirm in the dialog
**Expected Results**: Toast "Booking cancelled successfully"; dialog closes; user stays on `/bookings`; the cancelled card is removed and the other bookings remain
**Business Rule**: Flow 4 — Cancel booking; `BookingCard` cancel mutation (no redirect, unlike the detail page)
**Suggested Layer**: E2E

---

### TC-009: Filter bookings by eventId via API
**Category**: Happy Path
**Priority**: P2
**Preconditions**: User has bookings for at least two different events
**Steps**:
1. GET `/api/bookings?eventId=<eventA>` with a valid token
**Expected Results**: 200; every item in `data` has `eventId === eventA`; `pagination.total` equals the count for that event only
**Business Rule**: `bookingRepository.findAll` supports `eventId` filter
**Suggested Layer**: API

---

## Business Rules

### TC-100: FIFO pruning — 10th booking replaces oldest booking from a different event
**Category**: Business Rule
**Priority**: P0
**Preconditions**: User has exactly 9 bookings (all for different events); user has JWT token
**Steps**:
1. Note the oldest booking ID
2. Create a new booking (10th) for a different event via `POST /api/bookings`
3. Retrieve all user bookings
**Expected Results**: Total booking count remains 9; the oldest booking is deleted; the new booking is present
**Business Rule**: Max 9 bookings per user; FIFO pruning prefers deleting from a different event
**Suggested Layer**: API

---

### TC-101: FIFO pruning — same-event fallback permanently burns a seat
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User has exactly 9 bookings all for the SAME event; enough seats remain
**Steps**:
1. Create a 10th booking for the same event
2. Retrieve the event's available seats
**Expected Results**: Oldest booking is deleted; new booking is created; `availableSeats` decremented by the new booking's quantity (seat permanently burned via `decrementSeats`)
**Business Rule**: `sameEventFallback` path in `bookingService.createBooking`
**Suggested Layer**: API

---

### TC-102: Booking reference first character matches event title first character
**Category**: Business Rule
**Priority**: P0
**Preconditions**: User is logged in; event with known title exists (e.g., "Tech Conference Bangalore")
**Steps**:
1. Book the event
2. Read the `bookingRef` from the confirmation card or API response
**Expected Results**: `bookingRef` starts with the uppercase first character of the event title (e.g., "T-XXXXXX" for "Tech Conference")
**Business Rule**: `randomRef` function: prefix = `eventTitle[0].toUpperCase()`; Rule 7
**Suggested Layer**: E2E / API

---

### TC-103: Refund eligibility — single ticket booking is eligible
**Category**: Business Rule
**Priority**: P0
**Preconditions**: User has a booking with quantity = 1
**Steps**:
1. Navigate to `/bookings/:id` for the single-ticket booking
2. Click "Check eligibility for refund?"
3. Wait for spinner to disappear (4 seconds)
4. Read the refund result
**Expected Results**: `#refund-result` shows green "Eligible for refund. Single-ticket bookings qualify for a full refund."
**Business Rule**: Rule 8 — quantity === 1 → eligible
**Suggested Layer**: E2E

---

### TC-104: Refund eligibility — multi-ticket booking is NOT eligible
**Category**: Business Rule
**Priority**: P0
**Preconditions**: User has a booking with quantity > 1 (e.g., 3 tickets)
**Steps**:
1. Navigate to `/bookings/:id` for the multi-ticket booking
2. Click "Check eligibility for refund?"
3. Wait for spinner to disappear (4 seconds)
4. Read the refund result
**Expected Results**: `#refund-result` shows red "Not eligible for refund. Group bookings (3 tickets) are non-refundable." with correct quantity displayed
**Business Rule**: Rule 8 — quantity > 1 → not eligible
**Suggested Layer**: E2E

---

### TC-105: Refund eligibility spinner shows for approximately 4 seconds
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User is on a booking detail page
**Steps**:
1. Click "Check eligibility for refund?"
2. Immediately check for spinner
3. Observe when spinner disappears and result appears
**Expected Results**: `#refund-spinner` is visible immediately after clicking; spinner disappears and `#refund-result` appears after ~4 seconds
**Business Rule**: Rule 8 — `setTimeout(..., 4000)` in `RefundEligibility` component
**Suggested Layer**: E2E / Component

---

### TC-106: Total price is calculated as price × quantity
**Category**: Business Rule
**Priority**: P0
**Preconditions**: User books an event with known price
**Steps**:
1. Book an event (e.g., price $1499, quantity 3)
2. View the booking detail page
**Expected Results**: "Total Paid" shows $4,497 (1499 × 3); `totalPrice` in API response equals `event.price × quantity`
**Business Rule**: Rule 9 — `totalPrice = event.price × quantity`
**Suggested Layer**: E2E / API

---

### TC-107: Bookings page shows max 10 bookings per page (pagination)
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User has more than 10 bookings visible in DB (unlikely with limit 9, but relevant for API pagination param)
**Steps**:
1. Send `GET /api/bookings?page=1&limit=10`
**Expected Results**: Response includes `pagination.limit = 10`, `pagination.totalPages`, and `data` array with at most 10 items
**Business Rule**: Rule 4 — max 9 bookings per user; API default limit = 10
**Suggested Layer**: API

---

### TC-108: Cancelling a booking releases seat count for dynamic events (computed)
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User has a dynamic (user-created) event with a booking
**Steps**:
1. Note the current available seats for the event (computed: totalSeats - booked quantities)
2. Cancel the booking for that event
3. Re-fetch the event detail
**Expected Results**: Available seats increase by the cancelled booking's quantity
**Business Rule**: Rule 6 — dynamic events compute seats as `totalSeats - sum(user's booking quantities)`; cancellation removes the booking record
**Suggested Layer**: API / E2E

---

### TC-109: Bookings list shows "Clear all bookings" button whenever bookings exist
**Category**: Business Rule
**Priority**: P2
**Preconditions**: User has at least one booking
**Steps**:
1. Navigate to `/bookings`
2. Look for "Clear all bookings" link
**Expected Results**: "Clear all bookings" link is visible in the top-right of the page header
**Business Rule**: Flow 4 — UI always shows clear option when bookings exist
**Suggested Layer**: E2E / Component

---

### TC-110: Static event seat count is per-user: reduces on booking, restores on cancellation
**Category**: Business Rule
**Priority**: P0
**Preconditions**: User is logged in; static event (e.g. "Marathon Chennai") is known; user has no bookings for it
**Steps**:
1. GET `/api/events/:id`; note `availableSeats` (S)
2. Book 3 tickets
3. GET event again
4. Cancel the booking
5. GET event again
**Expected Results**: After booking: `availableSeats` = S − 3. After cancel: `availableSeats` = S. The DB `availableSeats` field itself is unchanged
**Business Rule**: `withPersonalSeats` applies to ALL events (code behaviour; the domain doc says static seats are a fixed field — confirm which is intended)
**Suggested Layer**: API

---

### TC-111: Bookings list is ordered newest first
**Category**: Business Rule
**Priority**: P2
**Preconditions**: User has cleared bookings
**Steps**:
1. Book event "Tech Conference Bangalore"
2. Book event "Holi Festival Delhi"
3. Navigate to `/bookings`
**Expected Results**: First card is the Holi booking (ref starts with "H"), second is the Tech booking ("T")
**Business Rule**: `orderBy: { createdAt: 'desc' }` in bookingRepository.findAll
**Suggested Layer**: E2E / API

---

### TC-112: Deleting a user-created event cascades to its bookings
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User created an event and booked it
**Steps**:
1. Note the booking id
2. Delete the event from `/admin/events`
3. GET `/api/bookings/:id`
4. Navigate to `/bookings`
**Expected Results**: API returns 404; the booking no longer appears in the list; navigating to `/bookings/:id` shows "Booking not found"
**Business Rule**: Booking.eventId — cascade delete with Event
**Suggested Layer**: API + E2E

---

### TC-113: Clear All Bookings restores seat counts for all affected events
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User has bookings across 2+ events (static and user-created)
**Steps**:
1. Note `availableSeats` for each event
2. Note the quantities booked
3. Clear all bookings
4. Re-fetch events
**Expected Results**: Every event's `availableSeats` goes back up by the total quantity the user had booked for it
**Business Rule**: Seat count restores on cancellation; seats are computed per user
**Suggested Layer**: API

---

### TC-114: Same-event FIFO fallback permanently decrements the DB seat count
**Category**: Business Rule
**Priority**: P1
**Preconditions**: User has 9 bookings, all for the same event E
**Steps**:
1. Note `availableSeats` for E
2. Book E again with quantity 1
3. Clear all bookings
4. Re-fetch E
**Expected Results**: After clearing, `availableSeats` is 1 lower than the original value. The seat is burned permanently via `decrementSeats`, not restored by cancellation
**Business Rule**: bookingService.createBooking `sameEventFallback` branch
**Suggested Layer**: API

---

## Security

### TC-200: Cross-user booking access returns "Access Denied" (UI)
**Category**: Security
**Priority**: P0
**Preconditions**: Two test accounts exist (rahulshetty1@gmail.com and rahulshetty1@yahoo.com); User A has a booking
**Steps**:
1. Log in as User A, create a booking, note the booking ID
2. Log out (clear localStorage JWT)
3. Log in as User B
4. Navigate to `/bookings/:userA_booking_id`
**Expected Results**: Page shows "Access Denied" title and "You are not authorized to view this booking." description
**Business Rule**: Rule 2 — cross-user access returns 403; frontend renders "Access Denied" on 403 response
**Suggested Layer**: E2E

---

### TC-201: Cross-user booking access returns 403 via API
**Category**: Security
**Priority**: P0
**Preconditions**: User A has a booking; User B has a valid JWT
**Steps**:
1. Send `GET /api/bookings/:userA_booking_id` with User B's JWT
**Expected Results**: HTTP 403; response body contains "You are not authorized to view this booking"
**Business Rule**: `bookingService.getBookingById` — `booking.userId !== userId` → ForbiddenError
**Suggested Layer**: API

---

### TC-202: Cross-user booking cancellation returns 403 via API
**Category**: Security
**Priority**: P0
**Preconditions**: User A has a booking; User B has a valid JWT
**Steps**:
1. Send `DELETE /api/bookings/:userA_booking_id` with User B's JWT
**Expected Results**: HTTP 403; booking is NOT deleted from the database
**Business Rule**: `bookingService.cancelBooking` — `booking.userId !== userId` → ForbiddenError
**Suggested Layer**: API

---

### TC-203: Unauthenticated access to bookings list returns 401
**Category**: Security
**Priority**: P0
**Preconditions**: No valid JWT
**Steps**:
1. Send `GET /api/bookings` without Authorization header
**Expected Results**: HTTP 401; "Unauthorized" error message
**Business Rule**: Auth middleware on all `/api/bookings` routes
**Suggested Layer**: API

---

### TC-204: Unauthenticated access to booking detail returns 401
**Category**: Security
**Priority**: P0
**Preconditions**: No valid JWT
**Steps**:
1. Send `GET /api/bookings/:id` without Authorization header
**Expected Results**: HTTP 401; "Unauthorized" error message
**Business Rule**: Auth middleware
**Suggested Layer**: API

---

### TC-205: Unauthenticated DELETE /api/bookings returns 401
**Category**: Security
**Priority**: P0
**Preconditions**: No valid JWT
**Steps**:
1. Send `DELETE /api/bookings` without Authorization header
**Expected Results**: HTTP 401
**Business Rule**: Auth middleware; `clearAllBookings` requires authenticated user
**Suggested Layer**: API

---

### TC-206: Cross-user booking lookup by ref returns 403
**Category**: Security
**Priority**: P1
**Preconditions**: User A has a booking with known ref; User B has a valid JWT
**Steps**:
1. Send `GET /api/bookings/ref/:userA_ref` with User B's JWT
**Expected Results**: HTTP 403; "You do not own this booking"
**Business Rule**: `bookingService.getBookingByRef` — ownership check
**Suggested Layer**: API

---

### TC-207: Clear All only deletes the caller's bookings
**Category**: Security
**Priority**: P0
**Preconditions**: User A and User B (`rahulshetty1@yahoo.com`) each have at least one booking
**Steps**:
1. As User A: DELETE `/api/bookings`
2. As User B: GET `/api/bookings`
**Expected Results**: User A gets 200 with "N booking(s) cleared" where N equals A's count only; User B's bookings are untouched
**Business Rule**: Sandbox isolation — `deleteAllForUser(userId)`
**Suggested Layer**: API

---

### TC-208: Booking by User A does not reduce seats seen by User B
**Category**: Security
**Priority**: P1
**Preconditions**: Two users; static event S
**Steps**:
1. User B: note `availableSeats` for S
2. User A: book 5 tickets on S
3. User B: GET S again
**Expected Results**: User B sees the same `availableSeats` as before
**Business Rule**: Per-user seat availability / sandbox isolation
**Suggested Layer**: API

---

### TC-209: Invalid or tampered JWT is rejected on booking endpoints
**Category**: Security
**Priority**: P0
**Preconditions**: None
**Steps**:
1. GET `/api/bookings` with `Authorization: Bearer invalid.token.here`
2. Repeat with a token signed using a different secret
3. Repeat with an expired token
4. Repeat with the header `Token xyz` (no `Bearer` prefix)
**Expected Results**: First three: 401 `Invalid or expired token`. Without the Bearer prefix: 401 `Unauthorized`
**Business Rule**: authMiddleware
**Suggested Layer**: API

---

### TC-210: Cannot book another user's private (dynamic) event
**Category**: Security
**Priority**: P0
**Preconditions**: User A created event X
**Steps**:
1. As User B: POST `/api/bookings` with `eventId` = X and a valid body
**Expected Results**: 404 `Event with id X not found` (the event's existence is not revealed); no booking is created
**Business Rule**: `eventRepository.findById` ownership filter (static OR own)
**Suggested Layer**: API

---

### TC-211: Booking response does not leak other users' data
**Category**: Security
**Priority**: P2
**Preconditions**: User has a booking
**Steps**:
1. GET `/api/bookings/:id`
**Expected Results**: The response contains `event` and the booking's own fields only, with no user record or password hash. `userId` is the caller's
**Business Rule**: Data exposure hygiene
**Suggested Layer**: API

---

## Negative / Error

### TC-300: Navigate to non-existent booking ID shows "Booking not found"
**Category**: Negative
**Priority**: P1
**Preconditions**: User is logged in
**Steps**:
1. Navigate to `/bookings/99999` (ID that does not exist)
**Expected Results**: Page shows "Booking not found" and "This booking doesn't exist or may have been cancelled." with "View My Bookings" button
**Business Rule**: `bookingService.getBookingById` throws NotFoundError → API returns 404; frontend renders not-found empty state
**Suggested Layer**: E2E

---

### TC-301: GET /api/bookings/:id with non-existent ID returns 404
**Category**: Negative
**Priority**: P1
**Preconditions**: User is authenticated
**Steps**:
1. Send `GET /api/bookings/99999` with valid JWT
**Expected Results**: HTTP 404; error message "Booking with id 99999 not found"
**Business Rule**: `bookingService.getBookingById` — NotFoundError
**Suggested Layer**: API

---

### TC-302: Create booking with insufficient seats returns 400
**Category**: Negative
**Priority**: P0
**Preconditions**: User is authenticated; event has 0 personal available seats (all booked by this user)
**Steps**:
1. Send `POST /api/bookings` with `quantity: 1` for a fully-booked event
**Expected Results**: HTTP 400; "Only 0 seat(s) available, but 1 requested"
**Business Rule**: `bookingService.createBooking` — `InsufficientSeatsError` when `personalAvailable < quantity`
**Suggested Layer**: API

---

### TC-303: Create booking for non-existent event returns 404
**Category**: Negative
**Priority**: P1
**Preconditions**: User is authenticated
**Steps**:
1. Send `POST /api/bookings` with `eventId: 99999`
**Expected Results**: HTTP 404; "Event with id 99999 not found"
**Business Rule**: `bookingService.createBooking` — event lookup fails → NotFoundError
**Suggested Layer**: API

---

### TC-304: Create booking with missing required fields returns 400
**Category**: Negative
**Priority**: P1
**Preconditions**: User is authenticated
**Steps**:
1. Send `POST /api/bookings` with missing `customerName`, `customerEmail`, or `customerPhone`
**Expected Results**: HTTP 400; validation error message listing missing fields
**Business Rule**: Input validators on the bookings route
**Suggested Layer**: API

---

### TC-305: Create booking with quantity = 0 or negative returns 400
**Category**: Negative
**Priority**: P1
**Preconditions**: User is authenticated
**Steps**:
1. Send `POST /api/bookings` with `quantity: 0`
2. Send `POST /api/bookings` with `quantity: -1`
**Expected Results**: HTTP 400; validation error for both cases
**Business Rule**: quantity must be 1–10 per booking model
**Suggested Layer**: API

---

### TC-306: Create booking with quantity > 10 returns 400
**Category**: Negative
**Priority**: P1
**Preconditions**: User is authenticated
**Steps**:
1. Send `POST /api/bookings` with `quantity: 11`
**Expected Results**: HTTP 400; validation error
**Business Rule**: quantity must be 1–10
**Suggested Layer**: API

---

### TC-307: Cancel a booking that has already been cancelled returns 404
**Category**: Negative
**Priority**: P1
**Preconditions**: User is authenticated; a booking exists
**Steps**:
1. Delete the booking via `DELETE /api/bookings/:id`
2. Attempt to delete the same booking again
**Expected Results**: HTTP 404; "Booking with id X not found"
**Business Rule**: `cancelBooking` uses `bookingRepository.findById` — not found after deletion
**Suggested Layer**: API

---

### TC-308: Bookings page shows error state when server is unreachable
**Category**: Negative
**Priority**: P2
**Preconditions**: Backend server is down or returns 500
**Steps**:
1. Navigate to `/bookings` with backend unavailable
**Expected Results**: Error empty state renders: "Couldn't load bookings", "Failed to connect to the server. Please try again.", and a "Retry" button
**Business Rule**: `isError` branch in `BookingsContent` component
**Suggested Layer**: Component / E2E

---

### TC-309: Server accepts a phone number with no digits
**Category**: Negative
**Priority**: P1
**Preconditions**: Valid token; static event
**Steps**:
1. POST `/api/bookings` with `customerPhone: "----------"` (10 dashes)
2. Repeat with `"(((   )))  "`
**Expected Results**: Expected: 400 "Customer phone must be at least 10 digits". Likely actual: 201. The validator counts characters, not digits, and the regex allows `-`, spaces and parentheses only. Probable bug, and inconsistent with the client check (`replace(/\D/g,'').length < 10`)
**Business Rule**: bookingValidator `customerPhone` — "Min 10 digits"
**Suggested Layer**: API

---

### TC-310: Customer field validation — name, email and phone formats
**Category**: Negative
**Priority**: P1
**Preconditions**: Valid token; static event
**Steps**:
1. POST with `customerName: "A"`
2. POST with `customerName: "   "`
3. POST with `customerEmail: "not-an-email"`
4. POST with `customerPhone: "98765abc12"`
5. POST with `customerPhone: "123456789"` (9 digits)
**Expected Results**: Each returns 400 `Validation failed` with `details[].field` set to the offending field and the matching message
**Business Rule**: bookingValidator rules
**Suggested Layer**: API

---

### TC-311: Client-side booking form validation blocks submission
**Category**: Negative
**Priority**: P1
**Preconditions**: User is on `/events/:id` for a static event
**Steps**:
1. Click "Confirm Booking" with all fields empty
2. Enter a phone with 9 digits and submit
**Expected Results**: Inline errors appear under each field (phone: "Enter a valid 10-digit phone"); no POST is sent
**Business Rule**: Booking form `validate()`
**Suggested Layer**: E2E / Component

---

### TC-312: Non-numeric or invalid booking ID
**Category**: Negative
**Priority**: P2
**Preconditions**: Valid token
**Steps**:
1. GET `/api/bookings/abc`
2. DELETE `/api/bookings/abc`
3. Navigate to `/bookings/abc`
**Expected Results**: API returns a clean 400 or 404, never a 500 or stack trace. The UI shows "Booking not found"
**Business Rule**: Discovered: `Number('abc')` = NaN is passed to Prisma
**Suggested Layer**: API + E2E

---

### TC-313: Lookup by non-existent booking reference returns 404
**Category**: Negative
**Priority**: P2
**Preconditions**: Valid token
**Steps**:
1. GET `/api/bookings/ref/Z-000000`
**Expected Results**: 404 `Booking with reference "Z-000000" not found`
**Business Rule**: bookingService.getBookingByRef
**Suggested Layer**: API

---

### TC-314: Cancel a non-existent booking ID returns 404
**Category**: Negative
**Priority**: P2
**Preconditions**: Valid token
**Steps**:
1. DELETE `/api/bookings/99999999`
**Expected Results**: 404 `Booking with id 99999999 not found`
**Business Rule**: bookingService.cancelBooking
**Suggested Layer**: API

---

### TC-315: Cancel failure shows an error toast and keeps the booking
**Category**: Negative
**Priority**: P2
**Preconditions**: User is on a booking card or the detail page
**Steps**:
1. Mock DELETE `/api/bookings/:id` to return 500
2. Click Cancel, then confirm
**Expected Results**: Error toast with the server message; dialog closes; no redirect; booking still listed
**Business Rule**: `useCancelBooking` onError handlers
**Suggested Layer**: E2E (route mock)

---

## Edge Cases

### TC-400: Exactly 9 bookings — adding a 10th prunes oldest from a DIFFERENT event (preferred)
**Category**: Edge Case
**Priority**: P0
**Preconditions**: User has exactly 9 bookings across multiple events
**Steps**:
1. Note the ID of the oldest booking (different event from the new booking's event)
2. Create a new (10th) booking for Event X
3. Check the bookings list
**Expected Results**: Count stays at 9; oldest booking (different event) is gone; new booking is present
**Business Rule**: `findOldestUserBookingExcludingEvent` preferential pruning in `bookingService.createBooking`
**Suggested Layer**: API

---

### TC-401: Exactly 9 bookings all from same event — 10th triggers same-event fallback and burns seat
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User has 9 bookings all for Event X
**Steps**:
1. Create a new booking for Event X (10th)
2. Re-fetch Event X's available seats
**Expected Results**: Oldest booking removed; new booking created; `availableSeats` is permanently decremented by the new quantity (seat burned via `eventRepository.decrementSeats`)
**Business Rule**: `sameEventFallback = true` → `decrementSeats` called in `bookingService.createBooking`
**Suggested Layer**: API

---

### TC-402: Booking with quantity = 1 (minimum) — full happy path
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User is logged in; event has available seats
**Steps**:
1. Navigate to event detail page
2. Leave quantity at 1 (default minimum)
3. Fill customer form and confirm booking
**Expected Results**: Booking created with `quantity: 1`; `totalPrice = price × 1`; booking ref generated
**Business Rule**: quantity boundary: 1 is minimum
**Suggested Layer**: E2E

---

### TC-403: Booking with quantity = 10 (maximum)
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User is logged in; event has >= 10 available seats
**Steps**:
1. Navigate to event detail; click "+" 9 times to reach quantity 10
2. Fill form and confirm booking
**Expected Results**: Booking created with `quantity: 10`; `totalPrice = price × 10`; increment button disabled at 10
**Business Rule**: quantity boundary: 10 is maximum; UI should prevent going above 10
**Suggested Layer**: E2E

---

### TC-404: Refund eligibility boundary — quantity = 2 is NOT eligible (just above threshold)
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User has a booking with quantity = 2
**Steps**:
1. Navigate to booking detail
2. Click "Check eligibility for refund?"
3. Wait 4 seconds
**Expected Results**: Result shows "Not eligible for refund. Group bookings (2 tickets) are non-refundable."
**Business Rule**: Rule 8 — threshold is quantity === 1; quantity = 2 is the first ineligible value
**Suggested Layer**: E2E

---

### TC-405: Booking reference uniqueness — collision retry mechanism
**Category**: Edge Case
**Priority**: P2
**Preconditions**: Many bookings exist with the same event title prefix (stress scenario)
**Steps**:
1. Create many bookings for events starting with the same letter
2. Verify each `bookingRef` is unique in DB
**Expected Results**: All booking references are unique; no duplicates; fallback timestamp-based ref used after 10 failed attempts
**Business Rule**: `generateUniqueRef` — up to 10 retries, then timestamp fallback
**Suggested Layer**: Unit

---

### TC-406: Clear all bookings when only one booking exists
**Category**: Edge Case
**Priority**: P2
**Preconditions**: User has exactly 1 booking
**Steps**:
1. Navigate to `/bookings`
2. Click "Clear all bookings" and confirm
**Expected Results**: Booking is deleted; page shows empty state; `DELETE /api/bookings` returns `{ deleted: 1 }`
**Business Rule**: `clearAllBookings` — `deleteAllForUser` returns count of deleted records
**Suggested Layer**: E2E / API

---

### TC-407: Pagination on bookings list (API) — page 2 with partial results
**Category**: Edge Case
**Priority**: P2
**Preconditions**: User has more than the default page limit of bookings visible in API
**Steps**:
1. Send `GET /api/bookings?page=2&limit=5`
**Expected Results**: Returns page 2 results; `pagination.page = 2`; `data` array contains at most 5 items
**Business Rule**: Pagination behavior in `bookingService.getBookings`
**Suggested Layer**: API

---

### TC-408: Event title starting with a number — booking ref prefix is uppercase of that character
**Category**: Edge Case
**Priority**: P2
**Preconditions**: An event exists whose title starts with a digit (e.g., "100 Days Festival")
**Steps**:
1. Book the event
2. Check the `bookingRef`
**Expected Results**: `bookingRef` starts with "1-XXXXXX" (digit is used as-is, `toUpperCase()` has no effect on digits)
**Business Rule**: `randomRef` — `prefix = (eventTitle?.[0] ?? 'E').toUpperCase()`
**Suggested Layer**: API / Unit

---

### TC-409: Failed booking at the 9-booking limit still prunes the oldest booking
**Category**: Edge Case
**Priority**: P0
**Preconditions**: User has exactly 9 bookings
**Steps**:
1. POST `/api/bookings` with a non-existent `eventId` (passes the validator, fails the event lookup)
2. GET `/api/bookings`
3. Repeat with a quantity larger than the available seats
**Expected Results**: Expected: the request fails and the user still has 9 bookings. Likely actual: 404 or 400 is returned but the oldest booking was already deleted, leaving 8. Data loss bug: pruning runs before the event and seat checks
**Business Rule**: FIFO pruning should only apply when a booking is created
**Suggested Layer**: API

---

### TC-410: Same-event fallback burns a seat on a static event for ALL users
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User A has 9 bookings all on static event S; User B is logged in
**Steps**:
1. User B: note `availableSeats` for S
2. User A: book S again
3. User B: re-fetch S
**Expected Results**: Shows the side effect: User B's `availableSeats` for S drops by the quantity A booked. A shared static event is mutated, which breaks sandbox isolation
**Business Rule**: Sandbox isolation vs the `decrementSeats` fallback
**Suggested Layer**: API

---

### TC-411: Clear All with zero bookings
**Category**: Edge Case
**Priority**: P2
**Preconditions**: User has no bookings
**Steps**:
1. DELETE `/api/bookings`
2. On `/bookings` click "Clear all bookings" and accept
**Expected Results**: API returns 200 `0 booking(s) cleared`; the UI stays in the empty state with no error
**Business Rule**: bookingService.clearAllBookings
**Suggested Layer**: API + E2E

---

### TC-412: Quantity stepper bounds tied to available seats
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User-created event with `totalSeats` = 3
**Steps**:
1. Open `/events/:id`
2. Click + until it is disabled
**Expected Results**: The stepper stops at 3 and shows "(max 3)"; − is disabled at 1; for events with more than 10 seats the max is 10
**Business Rule**: `maxQty = Math.min(10, availableSeats)`
**Suggested Layer**: E2E / Component

---

### TC-413: Booking the last available seats then showing Sold Out
**Category**: Edge Case
**Priority**: P1
**Preconditions**: User-created event with `totalSeats` = 2
**Steps**:
1. Book 2 tickets
2. Revisit `/events/:id`
3. Try POST quantity 1 via API
**Expected Results**: The UI shows `#confirm-booking` disabled with the label "Sold Out" and the card shows "SOLD OUT". The API returns 400 `Only 0 seat(s) available, but 1 requested`
**Business Rule**: Insufficient seats; sold-out UI
**Suggested Layer**: E2E + API

---

### TC-414: Invalid pagination params fall back to defaults
**Category**: Edge Case
**Priority**: P3
**Preconditions**: User has bookings
**Steps**:
1. GET `/api/bookings?page=abc&limit=0`
2. GET `/api/bookings?page=-1`
**Expected Results**: First: `page`=1, `limit`=10. Second: a clean 4xx or the first page. Never a 500 (a negative `skip` sent to Prisma)
**Business Rule**: `Number(x) || default` in bookingService.getBookings
**Suggested Layer**: API

---

### TC-415: Total price with decimal event price
**Category**: Edge Case
**Priority**: P2
**Preconditions**: User-created event priced 99.99
**Steps**:
1. Book 3 tickets
**Expected Results**: API `totalPrice` = 299.97 with no float drift such as 299.96999. The UI shows $300 because the formatter drops decimals; flag this if exact cents should be shown
**Business Rule**: totalPrice = price × quantity
**Suggested Layer**: API + E2E

---

## UI State

### TC-500: Bookings list shows skeleton loading state while fetching
**Category**: UI State
**Priority**: P1
**Preconditions**: User navigates to `/bookings` (slow network or first load)
**Steps**:
1. Navigate to `/bookings` with throttled network
2. Observe the page before data loads
**Expected Results**: 5 `BookingCardSkeleton` placeholders are shown while `isLoading = true`; no real booking data yet
**Business Rule**: `isLoading` branch in `BookingsContent`
**Suggested Layer**: Component / E2E

---

### TC-501: Bookings list shows empty state when user has no bookings
**Category**: UI State
**Priority**: P1
**Preconditions**: User is logged in with zero bookings
**Steps**:
1. Navigate to `/bookings`
**Expected Results**: Empty state renders with "No bookings yet", "You haven't booked any events yet..." description, and "Browse Events" button linking to `/events`
**Business Rule**: `bookings.length === 0` branch in `BookingsContent`
**Suggested Layer**: E2E / Component

---

### TC-502: Booking detail page shows loading spinner while fetching
**Category**: UI State
**Priority**: P2
**Preconditions**: User navigates to `/bookings/:id` on slow network
**Steps**:
1. Navigate to `/bookings/:id` with throttled network
2. Observe the page before data loads
**Expected Results**: Full-screen spinner (`Spinner size="lg"`) is visible while `isLoading = true`
**Business Rule**: `isLoading` branch in `BookingDetailPage`
**Suggested Layer**: Component

---

### TC-503: Cancel booking confirmation dialog appears before deletion
**Category**: UI State
**Priority**: P0
**Preconditions**: User is on a booking detail page
**Steps**:
1. Click "Cancel Booking" button
2. Observe dialog
**Expected Results**: `ConfirmDialog` appears with title "Cancel this booking?", description mentioning the booking ref and seat count, "Yes, cancel it" and close buttons
**Business Rule**: Two-step confirmation prevents accidental cancellations
**Suggested Layer**: E2E / Component

---

### TC-504: Cancel booking dialog close without confirming does NOT cancel
**Category**: UI State
**Priority**: P1
**Preconditions**: User is on a booking detail page
**Steps**:
1. Click "Cancel Booking"
2. Click the close/dismiss button on the dialog (not "Yes, cancel it")
3. Observe booking status
**Expected Results**: Dialog closes; booking remains in the list; no API call made
**Business Rule**: `onClose` sets `confirm = false`; `handleCancel` only runs on confirm
**Suggested Layer**: E2E

---

### TC-505: Booking detail breadcrumb displays the booking reference
**Category**: UI State
**Priority**: P2
**Preconditions**: User navigates to a valid booking detail page
**Steps**:
1. Navigate to `/bookings/:id`
2. Observe the breadcrumb nav at the top
**Expected Results**: Breadcrumb shows "My Bookings / {bookingRef}" where bookingRef is in monospace font
**Business Rule**: Breadcrumb uses `booking.bookingRef`
**Suggested Layer**: E2E

---

### TC-506: Cancel booking success — toast and redirect
**Category**: UI State
**Priority**: P0
**Preconditions**: User confirms booking cancellation
**Steps**:
1. Confirm cancellation in the dialog
2. Observe page transition and notifications
**Expected Results**: Success toast "Booking cancelled successfully" appears; user is redirected to `/bookings`
**Business Rule**: `onSuccess` callback in `handleCancel`
**Suggested Layer**: E2E

---

### TC-507: "Clear all bookings" button shows "Clearing..." while in progress
**Category**: UI State
**Priority**: P2
**Preconditions**: User has bookings; network is slow
**Steps**:
1. Click "Clear all bookings" and confirm dialog
2. Observe the button state while request is in flight
**Expected Results**: Button text changes to "Clearing…" and is disabled (`disabled:opacity-50`) during the API call
**Business Rule**: `clearing` state variable in `BookingsContent`
**Suggested Layer**: Component / E2E

---

### TC-508: Refund eligibility — "Check eligibility" button hidden after result shown
**Category**: UI State
**Priority**: P2
**Preconditions**: User is on a booking detail page in idle refund state
**Steps**:
1. Click "Check eligibility for refund?"
2. Wait for result to appear
**Expected Results**: After status transitions from "idle" → "checking" → "eligible/ineligible", the initial button is no longer visible; spinner replaces it during check; result card replaces spinner after 4 seconds
**Business Rule**: `RefundEligibility` component status state machine: idle → checking → eligible/ineligible
**Suggested Layer**: E2E / Component

---

### TC-509: Booking detail shows "Access Denied" state for 403 errors
**Category**: UI State
**Priority**: P0
**Preconditions**: Another user's booking ID is known
**Steps**:
1. Log in as User B
2. Navigate to `/bookings/:userA_booking_id`
3. Observe the rendered state
**Expected Results**: `EmptyState` with title "Access Denied" and description "You are not authorized to view this booking." renders (not "Booking not found")
**Business Rule**: Frontend checks `error.status === 403` to differentiate Access Denied vs Not Found
**Suggested Layer**: E2E

---

### TC-510: Bookings page pagination UI renders when total exceeds page size
**Category**: UI State
**Priority**: P2
**Preconditions**: API returns `pagination.totalPages > 1`
**Steps**:
1. Navigate to `/bookings` with enough bookings to trigger multi-page response
2. Observe pagination controls
**Expected Results**: `Pagination` component renders with correct `currentPage` and `totalPages`; clicking next page updates URL `?page=N` and loads next page of bookings
**Business Rule**: Pagination in `BookingsContent` driven by `pagination` from API response
**Suggested Layer**: E2E / Component

---

### TC-511: Dismissing the Clear All confirm() dialog keeps all bookings
**Category**: UI State
**Priority**: P1
**Preconditions**: User has 2+ bookings
**Steps**:
1. `page.once('dialog', d => d.dismiss())`
2. Click "Clear all bookings"
**Expected Results**: No DELETE request is sent; all cards remain; the button label stays "Clear all bookings"
**Business Rule**: `handleClearAll` — native `confirm()` guard
**Suggested Layer**: E2E

---

### TC-512: Booking card ticket label pluralisation
**Category**: UI State
**Priority**: P3
**Preconditions**: Bookings with quantity 1 and quantity 3
**Steps**:
1. Navigate to `/bookings`
**Expected Results**: Cards read "1 ticket" and "3 tickets"
**Business Rule**: BookingCard label
**Suggested Layer**: Component

---

### TC-513: Cancel dialog text includes the booking ref and seat count
**Category**: UI State
**Priority**: P2
**Preconditions**: A booking with quantity 2
**Steps**:
1. Click Cancel on the card
2. Click "Cancel Booking" on the detail page
**Expected Results**: Card dialog: "This will cancel <REF> and release 2 seat(s)…". Detail dialog: "Cancelling <REF> will release 2 seat(s)…"
**Business Rule**: ConfirmDialog descriptions
**Suggested Layer**: E2E / Component

---

### TC-514: Booking detail shows all sections and formatted values
**Category**: UI State
**Priority**: P2
**Preconditions**: A booking for a static event
**Steps**:
1. Open `/bookings/:id`
**Expected Results**: Event Details, Customer Details, Payment Summary, Refund and Booking Information sections are visible; `Booking ID` shows `#<id>`; prices use USD with no decimals; the status badge reads "confirmed"
**Business Rule**: Booking detail page layout
**Suggested Layer**: E2E

---

### TC-515: Bookings list error state with Retry
**Category**: UI State
**Priority**: P2
**Preconditions**: Mock GET `/api/bookings` to return 500 once, then succeed
**Steps**:
1. Navigate to `/bookings`
2. Click Retry
**Expected Results**: "Couldn't load bookings" is shown with a Retry button; after Retry the list renders
**Business Rule**: BookingsContent `isError` branch
**Suggested Layer**: E2E (route mock)

---

### TC-516: Booking detail is not served from a stale cache after cancelling
**Category**: UI State
**Priority**: P2
**Preconditions**: A booking exists
**Steps**:
1. Open `/bookings/:id`
2. Cancel the booking; the page redirects to `/bookings`
3. Click browser Back
**Expected Results**: The detail page shows "Booking not found" instead of the stale booking data
**Business Rule**: React Query `['booking', id]` key is not invalidated by `useCancelBooking` (only `['bookings']`)
**Suggested Layer**: E2E
