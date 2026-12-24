/**
 * EventHub API helpers for test setup and teardown.
 * Uses the Playwright `request` fixture (APIRequestContext) — no browser needed.
 */
import { expect } from '@playwright/test';

export const API_URL = process.env.API_URL || 'https://api.eventhub.rahulshettyacademy.com/api';

export const USER_A = { email: 'rahulshetty1@gmail.com', password: 'Magiclife1!' };
export const USER_B = { email: 'rahulshetty1@yahoo.com', password: 'Magiclife1!' };

export const VALID_CUSTOMER = {
  customerName:  'API Test User',
  customerEmail: 'apitest@example.com',
  customerPhone: '9876543210',
};

/** Build an Authorization header for a token */
export const auth = (token) => ({ Authorization: `Bearer ${token}` });

/** Log in via API and return { token, userId } */
export async function apiLogin(request, user = USER_A) {
  const res = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(res.status(), `login failed for ${user.email}`).toBe(200);
  const body = await res.json();
  return { token: body.token, userId: body.user.id };
}

/** Create a user-owned (dynamic) event with a known seat count; returns the event */
export async function createEvent(request, token, overrides = {}) {
  const eventDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const res = await request.post(`${API_URL}/events`, {
    headers: auth(token),
    data: {
      title:      `Booking API Test ${Date.now()}`,
      category:   'Conference',
      venue:      'Test Venue',
      city:       'Bangalore',
      eventDate,
      price:      100,
      totalSeats: 50,
      ...overrides,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data;
}

export async function deleteEvent(request, token, eventId) {
  return request.delete(`${API_URL}/events/${eventId}`, { headers: auth(token) });
}

/** GET an event as seen by this user (availableSeats is per-user) */
export async function getEvent(request, token, eventId) {
  const res = await request.get(`${API_URL}/events/${eventId}`, { headers: auth(token) });
  expect(res.status()).toBe(200);
  return (await res.json()).data;
}

/** Raw booking POST — returns the APIResponse so tests can assert on errors */
export async function postBooking(request, token, eventId, quantity = 1, customer = VALID_CUSTOMER) {
  return request.post(`${API_URL}/bookings`, {
    headers: auth(token),
    data: { eventId, quantity, ...customer },
  });
}

/** Create a booking and assert success; returns the booking */
export async function createBooking(request, token, eventId, quantity = 1) {
  const res = await postBooking(request, token, eventId, quantity);
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data;
}

/** List the user's bookings (first page, up to `limit`) */
export async function listBookings(request, token, query = {}) {
  const res = await request.get(`${API_URL}/bookings`, { headers: auth(token), params: { limit: 50, ...query } });
  expect(res.status()).toBe(200);
  return res.json();
}

export async function clearBookings(request, token) {
  const res = await request.delete(`${API_URL}/bookings`, { headers: auth(token) });
  expect(res.status()).toBe(200);
  return res.json();
}

/** Static (seeded) event with the most seats left for this user */
export async function findRoomyStaticEvent(request, token, minSeats = 10) {
  const res = await request.get(`${API_URL}/events`, { headers: auth(token), params: { limit: 50 } });
  const { data } = await res.json();
  const event = data
    .filter((e) => e.isStatic && e.availableSeats >= minSeats)
    .sort((a, b) => b.availableSeats - a.availableSeats)[0];
  expect(event, `no static event with >= ${minSeats} seats`).toBeTruthy();
  return event;
}
