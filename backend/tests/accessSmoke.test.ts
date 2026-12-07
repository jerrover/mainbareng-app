import app from '../src/index';

const id = '00000000-0000-4000-8000-000000000001';
const session = `/api/sessions/${id}`;
const profile = '/api/profile';
const receipt = `/api/receipts/sessions/${id}`;

const protectedRoutes: Array<[method: string, path: string]> = [
  ['GET', '/api/sessions/pending-reviews-count'],
  ['POST', `${session}/teams/split`],
  ['GET', `${session}/review-targets`],
  ['POST', `${session}/reviews`],
  ['PATCH', `${session}/status`],
  ['GET', '/api/sessions/messages/summary'],
  ['GET', `${session}/messages`],
  ['POST', `${session}/messages`],
  ['GET', `${profile}/me`],
  ['PUT', `${profile}/me`],
  ['GET', `${profile}/activities`],
  ['POST', `${profile}/activities`],
  ['DELETE', `${profile}/activities/futsal`],
  ['GET', `${profile}/me/credit-history`],
  ['GET', `${profile}/me/reviews`],
  ['GET', `${profile}/me/ovr`],
  ['GET', `${profile}/${id}/ovr`],
  ['GET', `${profile}/${id}/public`],
  ['POST', `${profile}/${id}/report`],
  ['GET', receipt],
  ['POST', `${receipt}/upload`],
  ['PATCH', `${receipt}/participants/${id}`]
];

it.each(protectedRoutes)('%s %s requires authentication', async (method, path) => {
  const response = await app.request(path, { method });
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ success: false, message: expect.any(String) });
});

it.each([
  ['GET', '/api/sessions/invalid-id', 400],
  ['GET', '/api/venues/nearby?lat=200&lng=0', 400],
  ['POST', '/api/receipts/verify', 400],
  ['POST', '/api/profile/reset-password', 400],
  ['GET', '/missing-route', 404]
])('%s %s returns %i for a request without valid input', async (method, path, status) => {
  const response = await app.request(String(path), { method: String(method) });
  expect(response.status).toBe(status);
  if (status === 400) expect(await response.json()).toMatchObject({ success: false });
});
