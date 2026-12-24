/**
 * Booking Management — API layer tests
 * Strategy: docs/test-strategy.md §2.2 (Tier 1 P0 + Tier 2 P1 API tests, plus cheap P2 negatives)
 *
 * Tests run against the backend API directly (no browser). Each test sets up its own data
 * via API, and afterEach clears bookings and deletes events it created.
 * Tests marked `test.fail()` document suspected app bugs: they pass while the bug exists
 * and will flag as "unexpectedly passed" once it is fixed.
 */
import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import {
  API_URL, USER_A, USER_B, VALID_CUSTOMER, auth,
  apiLogin, createEvent, deleteEvent, getEvent, postBooking, createBooking,
  listBookings, clearBookings, findRoomyStaticEvent,
} from '../helpers/eventhubApi.js';

const MAX_BOOKINGS = 9;
const NON_EXISTENT_ID = 999999999;

// ── Per-test state & cleanup ───────────────────────────────────────────────────
let userA;
let userB;
let createdEvents = [];

/** Create a dynamic event owned by `user` and register it for cleanup */
async function newEvent(request, user, overrides) {
  const event = await createEvent(request, user.token, overrides);
  createdEvents.push({ id: event.id, token: user.token });
  return event;
}

test.beforeEach(async ({ request }) => {
  userA = await apiLogin(request, USER_A);
  userB = await apiLogin(request, USER_B);
  await clearBookings(request, userA.token);
  createdEvents = [];
});

test.afterEach(async ({ request }) => {
  await clearBookings(request, userA.token);
  await clearBookings(request, userB.token);
  for (const { id, token } of createdEvents) await deleteEvent(request, token, id);
});

// ══════════════════════════════════════════════════════════════════════════════
test.describe('Bookings API — Authentication', () => {

  test('TC-203/204/205: requests without a token are rejected with 401', async ({ request }) => {
    // -- Step 1: Call list, detail and clear-all endpoints without Authorization --
    const responses = await Promise.all([
      request.get(`${API_URL}/bookings`),
      request.get(`${API_URL}/bookings/1`),
      request.delete(`${API_URL}/bookings`),
    ]);

    // -- Step 2: Every call is 401 Unauthorized --
    for (const res of responses) {
      expect(res.status()).toBe(401);
      expect((await res.json()).error).toBe('Unauthorized');
    }
  });

  test('TC-209: malformed, foreign-signed and non-Bearer tokens are rejected', async ({ request }) => {
    // -- Step 1: Build a structurally valid JWT signed with the wrong secret --
    const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const unsigned = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: userA.userId, email: USER_A.email })}`;
    const signature = crypto.createHmac('sha256', 'not-the-real-secret').update(unsigned).digest('base64url');
    const forgedToken = `${unsigned}.${signature}`;

    // -- Step 2: Malformed and forged Bearer tokens → "Invalid or expired token" --
    for (const token of ['invalid.token.here', forgedToken]) {
      const res = await request.get(`${API_URL}/bookings`, { headers: auth(token) });
      expect(res.status()).toBe(401);
      expect((await res.json()).error).toBe('Invalid or expired token');
    }

    // -- Step 3: Valid token sent without the Bearer scheme → "Unauthorized" --
    const res = await request.get(`${API_URL}/bookings`, { headers: { Authorization: `Token ${userA.token}` } });
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe('Unauthorized');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
test.describe('Bookings API — Cross-user isolation', () => {

  test('TC-201/206: another user cannot read a booking by id or by reference (403)', async ({ request }) => {
    // -- Step 1: User A books their own event --
    const event = await newEvent(request, userA);
    const booking = await createBooking(request, userA.token, event.id);

    // -- Step 2: User B requests it by id and by ref --
    const byId  = await request.get(`${API_URL}/bookings/${booking.id}`, { headers: auth(userB.token) });
    const byRef = await request.get(`${API_URL}/bookings/ref/${booking.bookingRef}`, { headers: auth(userB.token) });

    // -- Step 3: Both are forbidden --
    expect(byId.status()).toBe(403);
    expect(byRef.status()).toBe(403);
  });

  test('TC-202: another user cannot cancel a booking, and it remains for the owner', async ({ request }) => {
    // -- Step 1: User A books their own event --
    const event = await newEvent(request, userA);
    const booking = await createBooking(request, userA.token, event.id);

    // -- Step 2: User B tries to cancel it --
    const res = await request.delete(`${API_URL}/bookings/${booking.id}`, { headers: auth(userB.token) });

    // -- Step 3: Rejected with 404 (lookup is owner-scoped, see strategy §3.6) --
    expect(res.status()).toBe(404);

    // -- Step 4: Booking still exists for User A --
    const own = await request.get(`${API_URL}/bookings/${booking.id}`, { headers: auth(userA.token) });
    expect(own.status()).toBe(200);
  });

  test('TC-207: Clear All only deletes the caller\'s bookings', async ({ request }) => {
    // -- Step 1: Each user books their own event --
    const eventA = await newEvent(request, userA);
    const eventB = await newEvent(request, userB);
    await createBooking(request, userA.token, eventA.id);
    await createBooking(request, userA.token, eventA.id);
    await createBooking(request, userB.token, eventB.id);
    const bBefore = (await listBookings(request, userB.token)).pagination.total;

    // -- Step 2: User A clears all bookings --
    const result = await clearBookings(request, userA.token);

    // -- Step 3: Only A's 2 bookings were removed; B is untouched --
    expect(result.message).toBe('2 booking(s) cleared');
    expect((await listBookings(request, userA.token)).pagination.total).toBe(0);
    expect((await listBookings(request, userB.token)).pagination.total).toBe(bBefore);
  });

  test('TC-210: a user cannot book another user\'s private event (404)', async ({ request }) => {
    // -- Step 1: User A creates a private event --
    const event = await newEvent(request, userA);
    const bBefore = (await listBookings(request, userB.token)).pagination.total;

    // -- Step 2: User B tries to book it --
    const res = await postBooking(request, userB.token, event.id, 1);

    // -- Step 3: Event is hidden from B and no booking is created --
    expect(res.status()).toBe(404);
    expect((await res.json()).error).toBe(`Event with id ${event.id} not found`);
    expect((await listBookings(request, userB.token)).pagination.total).toBe(bBefore);
  });

  test('TC-208: a booking by one user does not change seats seen by another user', async ({ request }) => {
    // -- Step 1: User B notes seats on a shared static event --
    const staticEvent = await findRoomyStaticEvent(request, userB.token, 5);
    const seatsBeforeForB = (await getEvent(request, userB.token, staticEvent.id)).availableSeats;

    // -- Step 2: User A books 2 tickets on it --
    await createBooking(request, userA.token, staticEvent.id, 2);

    // -- Step 3: User B still sees the same count --
    expect((await getEvent(request, userB.token, staticEvent.id)).availableSeats).toBe(seatsBeforeForB);
  });

  test('TC-211: booking payload does not expose user or credential data', async ({ request }) => {
    // -- Step 1: Create and fetch a booking --
    const event = await newEvent(request, userA);
    const booking = await createBooking(request, userA.token, event.id);
    const res = await request.get(`${API_URL}/bookings/${booking.id}`, { headers: auth(userA.token) });
    const { data } = await res.json();

    // -- Step 2: Only booking + event fields; no user record or password --
    expect(data.userId).toBe(userA.userId);
    expect(data).not.toHaveProperty('user');
    expect(JSON.stringify(data)).not.toContain('password');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
test.describe('Bookings API — Business rules', () => {

  test('TC-102: booking ref starts with the uppercased first character of the event title', async ({ request }) => {
    // -- Step 1: Create an event whose title starts with a lowercase letter --
    const event = await newEvent(request, userA, { title: `zebra Fest ${Date.now()}` });

    // -- Step 2: Book it --
    const booking = await createBooking(request, userA.token, event.id);

    // -- Step 3: Ref is Z-XXXXXX --
    expect(booking.bookingRef).toMatch(/^Z-[A-Z0-9]{6}$/);
  });

  test('TC-106/403: maximum quantity (10) is accepted and totalPrice = price × quantity', async ({ request }) => {
    // -- Step 1: Event priced 100 --
    const event = await newEvent(request, userA, { price: 100 });

    // -- Step 2: Book the maximum 10 tickets --
    const booking = await createBooking(request, userA.token, event.id, 10);

    // -- Step 3: Quantity and price are correct --
    expect(booking.quantity).toBe(10);
    expect(Number(booking.totalPrice)).toBe(1000);
    expect(booking.status).toBe('confirmed');
  });

  test('TC-415: decimal price multiplies without float drift', async ({ request }) => {
    // -- Step 1: Event priced 99.99 --
    const event = await newEvent(request, userA, { price: 99.99 });

    // -- Step 2: Book 3 tickets --
    const booking = await createBooking(request, userA.token, event.id, 3);

    // -- Step 3: Total is exactly 299.97 --
    expect(Number(booking.totalPrice)).toBe(299.97);
  });

  test('TC-108: cancelling restores seats on a user-created event', async ({ request }) => {
    // -- Step 1: Event with 50 seats; book 4 --
    const event = await newEvent(request, userA, { totalSeats: 50 });
    const booking = await createBooking(request, userA.token, event.id, 4);
    expect((await getEvent(request, userA.token, event.id)).availableSeats).toBe(46);

    // -- Step 2: Cancel the booking --
    const res = await request.delete(`${API_URL}/bookings/${booking.id}`, { headers: auth(userA.token) });
    expect(res.status()).toBe(200);

    // -- Step 3: Seats are back to 50 --
    expect((await getEvent(request, userA.token, event.id)).availableSeats).toBe(50);
  });

  test('TC-110: static event seats drop on booking and restore on cancellation (per user)', async ({ request }) => {
    // -- Step 1: Note seats on a static event --
    const staticEvent = await findRoomyStaticEvent(request, userA.token, 5);
    const seatsBefore = (await getEvent(request, userA.token, staticEvent.id)).availableSeats;

    // -- Step 2: Book 3 tickets → seats drop by 3 --
    const booking = await createBooking(request, userA.token, staticEvent.id, 3);
    expect((await getEvent(request, userA.token, staticEvent.id)).availableSeats).toBe(seatsBefore - 3);

    // -- Step 3: Cancel → seats restored --
    await request.delete(`${API_URL}/bookings/${booking.id}`, { headers: auth(userA.token) });
    expect((await getEvent(request, userA.token, staticEvent.id)).availableSeats).toBe(seatsBefore);
  });

  test('TC-113: Clear All restores seats on every affected event', async ({ request }) => {
    // -- Step 1: Book on two events --
    const eventOne = await newEvent(request, userA, { totalSeats: 20 });
    const eventTwo = await newEvent(request, userA, { totalSeats: 30 });
    await createBooking(request, userA.token, eventOne.id, 5);
    await createBooking(request, userA.token, eventTwo.id, 2);
    await createBooking(request, userA.token, eventTwo.id, 3);

    // -- Step 2: Clear all --
    await clearBookings(request, userA.token);

    // -- Step 3: Both events are back to full capacity --
    expect((await getEvent(request, userA.token, eventOne.id)).availableSeats).toBe(20);
    expect((await getEvent(request, userA.token, eventTwo.id)).availableSeats).toBe(30);
  });

  test('TC-112: deleting an event cascades to its bookings', async ({ request }) => {
    // -- Step 1: Book a user-created event --
    const event = await newEvent(request, userA);
    const booking = await createBooking(request, userA.token, event.id);

    // -- Step 2: Delete the event --
    const del = await deleteEvent(request, userA.token, event.id);
    expect(del.status()).toBe(200);

    // -- Step 3: The booking is gone --
    const res = await request.get(`${API_URL}/bookings/${booking.id}`, { headers: auth(userA.token) });
    expect(res.status()).toBe(404);
  });

  test('TC-111: bookings are listed newest first', async ({ request }) => {
    // -- Step 1: Two bookings on different events, in order --
    const first  = await newEvent(request, userA, { title: `Alpha ${Date.now()}` });
    const second = await newEvent(request, userA, { title: `Bravo ${Date.now()}` });
    const older = await createBooking(request, userA.token, first.id);
    const newer = await createBooking(request, userA.token, second.id);

    // -- Step 2: List --
    const { data } = await listBookings(request, userA.token);

    // -- Step 3: Newest is first --
    expect(data.map((b) => b.id)).toEqual([newer.id, older.id]);
  });

  test('TC-302/413: booking more seats than remain is rejected with 400', async ({ request }) => {
    // -- Step 1: Event with only 2 seats; book both --
    const event = await newEvent(request, userA, { totalSeats: 2 });
    await createBooking(request, userA.token, event.id, 2);

    // -- Step 2: Try to book one more --
    const res = await postBooking(request, userA.token, event.id, 1);

    // -- Step 3: Rejected with the remaining-seat message --
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('Only 0 seat(s) available, but 1 requested');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
test.describe('Bookings API — FIFO limit (9 bookings)', () => {
  test.describe.configure({ timeout: 90_000 });

  test('TC-100/400: 10th booking prunes the oldest booking from a different event', async ({ request }) => {
    // -- Step 1: Oldest booking on event One, then 8 on event Two (total 9) --
    const eventOne = await newEvent(request, userA);
    const eventTwo = await newEvent(request, userA);
    const oldest = await createBooking(request, userA.token, eventOne.id);
    for (let i = 0; i < MAX_BOOKINGS - 1; i++) await createBooking(request, userA.token, eventTwo.id);
    expect((await listBookings(request, userA.token)).pagination.total).toBe(MAX_BOOKINGS);

    // -- Step 2: Book event Two a 10th time --
    const tenth = await createBooking(request, userA.token, eventTwo.id);

    // -- Step 3: Still 9 bookings; the oldest (event One) is gone; the new one exists --
    const { data, pagination } = await listBookings(request, userA.token);
    expect(pagination.total).toBe(MAX_BOOKINGS);
    const ids = data.map((b) => b.id);
    expect(ids).not.toContain(oldest.id);
    expect(ids).toContain(tenth.id);
  });

  test('TC-101/401/114: all 9 on one event — fallback prunes same event and permanently burns seats', async ({ request }) => {
    // -- Step 1: 9 single-ticket bookings on one 50-seat event --
    const event = await newEvent(request, userA, { totalSeats: 50 });
    for (let i = 0; i < MAX_BOOKINGS; i++) await createBooking(request, userA.token, event.id);
    expect((await getEvent(request, userA.token, event.id)).availableSeats).toBe(41);

    // -- Step 2: 10th booking on the same event --
    await createBooking(request, userA.token, event.id);

    // -- Step 3: Still 9 bookings, but the seat count dropped anyway (seat burned) --
    expect((await listBookings(request, userA.token)).pagination.total).toBe(MAX_BOOKINGS);
    expect((await getEvent(request, userA.token, event.id)).availableSeats).toBe(40);

    // -- Step 4: After clearing, the burned seat is NOT restored (49, not 50) --
    await clearBookings(request, userA.token);
    expect((await getEvent(request, userA.token, event.id)).availableSeats).toBe(49);
  });

  test('TC-409: a failed booking at the limit must not prune an existing booking', async ({ request }) => {
    test.fail(true, 'Suspected bug: bookingService.createBooking prunes before validating the event/seats');

    // -- Step 1: Fill the sandbox to 9 bookings --
    const event = await newEvent(request, userA);
    for (let i = 0; i < MAX_BOOKINGS; i++) await createBooking(request, userA.token, event.id);

    // -- Step 2: Attempt a booking for a non-existent event --
    const res = await postBooking(request, userA.token, NON_EXISTENT_ID, 1);
    expect(res.status()).toBe(404);

    // -- Step 3: The user should still have all 9 bookings --
    expect((await listBookings(request, userA.token)).pagination.total).toBe(MAX_BOOKINGS);
  });

  test.fixme('TC-410: same-event fallback on a STATIC event lowers seats for other users', async () => {
    // Not automated against the shared hosted environment: reproducing it permanently
    // burns seats on a seeded event that every student uses. Run only against a local DB.
  });
});

// ══════════════════════════════════════════════════════════════════════════════
test.describe('Bookings API — Validation', () => {

  test('TC-304: missing required fields return 400 with per-field details', async ({ request }) => {
    // -- Step 1: Post an empty body --
    const res = await request.post(`${API_URL}/bookings`, { headers: auth(userA.token), data: {} });

    // -- Step 2: 400 listing every required field --
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Validation failed');
    const fields = new Set(body.details.map((d) => d.field));
    for (const f of ['eventId', 'customerName', 'customerEmail', 'customerPhone', 'quantity']) {
      expect(fields, `missing detail for ${f}`).toContain(f);
    }
  });

  test('TC-305/306: quantity outside 1–10 or non-integer is rejected', async ({ request }) => {
    const event = await newEvent(request, userA);

    for (const quantity of [0, -1, 11, 'abc']) {
      // -- Step: Post with the invalid quantity --
      const res = await postBooking(request, userA.token, event.id, quantity);

      // -- Assert: 400 with a quantity error --
      expect(res.status(), `quantity=${quantity}`).toBe(400);
      const { details } = await res.json();
      expect(details.map((d) => d.field)).toContain('quantity');
    }
  });

  test('TC-310: invalid customer name, email and phone are rejected', async ({ request }) => {
    const event = await newEvent(request, userA);
    const cases = [
      { field: 'customerName',  value: 'A' },
      { field: 'customerName',  value: '   ' },
      { field: 'customerEmail', value: 'not-an-email' },
      { field: 'customerPhone', value: '98765abc12' },
      { field: 'customerPhone', value: '123456789' },
    ];

    for (const { field, value } of cases) {
      // -- Step: Post with one invalid field --
      const res = await postBooking(request, userA.token, event.id, 1, { ...VALID_CUSTOMER, [field]: value });

      // -- Assert: 400 naming that field --
      expect(res.status(), `${field}="${value}"`).toBe(400);
      const { details } = await res.json();
      expect(details.map((d) => d.field)).toContain(field);
    }
  });

  test('TC-309: a phone number containing no digits is rejected', async ({ request }) => {
    test.fail(true, 'Suspected bug: validator counts characters, not digits — "----------" is accepted');

    // -- Step 1: Post with a 10-dash phone --
    const event = await newEvent(request, userA);
    const res = await postBooking(request, userA.token, event.id, 1, { ...VALID_CUSTOMER, customerPhone: '----------' });

    // -- Step 2: Should be a validation error --
    expect(res.status()).toBe(400);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
test.describe('Bookings API — Lookups, not-found and query handling', () => {

  test('TC-007: booking can be looked up by its reference', async ({ request }) => {
    const event = await newEvent(request, userA);
    const booking = await createBooking(request, userA.token, event.id);

    const res = await request.get(`${API_URL}/bookings/ref/${booking.bookingRef}`, { headers: auth(userA.token) });

    expect(res.status()).toBe(200);
    expect((await res.json()).data.id).toBe(booking.id);
  });

  test('TC-009: bookings can be filtered by eventId', async ({ request }) => {
    // -- Step 1: Bookings on two events --
    const eventOne = await newEvent(request, userA);
    const eventTwo = await newEvent(request, userA);
    await createBooking(request, userA.token, eventOne.id);
    await createBooking(request, userA.token, eventOne.id);
    await createBooking(request, userA.token, eventTwo.id);

    // -- Step 2: Filter by event One --
    const { data, pagination } = await listBookings(request, userA.token, { eventId: eventOne.id });

    // -- Step 3: Only event One's bookings --
    expect(pagination.total).toBe(2);
    expect(data.every((b) => b.eventId === eventOne.id)).toBe(true);
  });

  test('TC-301/303/313/314: unknown ids and references return 404', async ({ request }) => {
    const headers = auth(userA.token);
    const responses = {
      getById:   await request.get(`${API_URL}/bookings/${NON_EXISTENT_ID}`, { headers }),
      getByRef:  await request.get(`${API_URL}/bookings/ref/Z-000000`, { headers }),
      cancel:    await request.delete(`${API_URL}/bookings/${NON_EXISTENT_ID}`, { headers }),
      bookEvent: await postBooking(request, userA.token, NON_EXISTENT_ID, 1),
    };

    for (const [name, res] of Object.entries(responses)) {
      expect(res.status(), name).toBe(404);
    }
  });

  test('TC-307: cancelling the same booking twice returns 404 the second time', async ({ request }) => {
    const event = await newEvent(request, userA);
    const booking = await createBooking(request, userA.token, event.id);
    const url = `${API_URL}/bookings/${booking.id}`;

    expect((await request.delete(url, { headers: auth(userA.token) })).status()).toBe(200);
    expect((await request.delete(url, { headers: auth(userA.token) })).status()).toBe(404);
  });

  test('TC-406/411: Clear All reports how many bookings it removed, including zero', async ({ request }) => {
    // -- Step 1: One booking → "1 booking(s) cleared" --
    const event = await newEvent(request, userA);
    await createBooking(request, userA.token, event.id);
    expect((await clearBookings(request, userA.token)).message).toBe('1 booking(s) cleared');

    // -- Step 2: Nothing left → "0 booking(s) cleared" --
    expect((await clearBookings(request, userA.token)).message).toBe('0 booking(s) cleared');
  });

  test('TC-414a: non-numeric page and zero limit fall back to defaults', async ({ request }) => {
    const res = await request.get(`${API_URL}/bookings`, { headers: auth(userA.token), params: { page: 'abc', limit: 0 } });

    expect(res.status()).toBe(200);
    const { pagination } = await res.json();
    expect(pagination.page).toBe(1);
    expect(pagination.limit).toBe(10);
  });

  test('TC-414b: negative page does not cause a server error', async ({ request }) => {
    test.fail(true, 'Suspected bug: page=-1 produces a negative skip and a 500');

    const res = await request.get(`${API_URL}/bookings`, { headers: auth(userA.token), params: { page: -1 } });

    expect(res.status()).toBeLessThan(500);
  });

  test('TC-312: non-numeric booking id does not cause a server error', async ({ request }) => {
    test.fail(true, 'Suspected bug: Number("abc") = NaN reaches Prisma and returns 500');

    const res = await request.get(`${API_URL}/bookings/abc`, { headers: auth(userA.token) });

    expect(res.status()).toBeLessThan(500);
  });
});
