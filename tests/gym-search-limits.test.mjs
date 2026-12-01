import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('gym searches are capped per user and across the project', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role;');
    await db.exec(await readFile(new URL('../supabase/gym-search-limits.sql', import.meta.url), 'utf8'));
    for (let user = 1; user <= 5; user++) {
      const id = `00000000-0000-0000-0000-${String(user).padStart(12, '0')}`;
      for (let request = 0; request < 20; request++) {
        const result = await db.query('select public.reserve_gym_search($1) as allowed', [id]);
        assert.equal(result.rows[0].allowed, true);
      }
      const result = await db.query('select public.reserve_gym_search($1) as allowed', [id]);
      assert.equal(result.rows[0].allowed, false);
    }
    const result = await db.query("select public.reserve_gym_search('00000000-0000-0000-0000-000000000006') as allowed");
    assert.equal(result.rows[0].allowed, false);
  } finally { await db.close(); }
});
