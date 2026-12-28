import assert from 'node:assert/strict';
import test from 'node:test';
import { createSiteLogin, memberRecord } from '../scripts/site-login.mjs';

test('member login serializes checks, limits failures across IDs and resumes after cooldown', async () => {
  let time = 0;
  const member = { username: '0042', password: '0017' };
  const record = await memberRecord(member.username, member.password);
  const operator = { username: 'admin', password: crypto.randomUUID() };
  const login = await createSiteLogin(record, operator.password, () => time);
  const first = login({ ...member, password: 'wrong' });
  assert.deepEqual(await login(member), { retry: 1 });
  assert.deepEqual(await first, {});
  time += 15 * 60_000;
  for (let n = 0; n < 4; n++) {
    assert.deepEqual(await login({ ...member, username: 'unknown-' + n }), {});
  }
  assert.deepEqual(await login({ ...member, password: '17' }), { retry: 60 });
  assert.deepEqual(await login(operator), { key: 'operator' });
  time += 59_999;
  assert.deepEqual(await login(member), { retry: 1 });
  time += 1;
  assert.deepEqual(await login(member), { key: 'member' });
});

test('member login fails closed without a record and reserves the operator ID', async () => {
  await assert.rejects(memberRecord('admin', 'unavailable'));
  const login = await createSiteLogin(null, crypto.randomUUID());
  assert.deepEqual(await login({ username: 'member', password: 'unavailable' }), {});
});
