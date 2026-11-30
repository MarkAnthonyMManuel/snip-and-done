/*
 * Browser smoke test against a MOCKED Supabase API (no real project needed).
 *
 *   NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build
 *   npx next start -p 3111 &
 *   npm i --no-save playwright && npx playwright install chromium   # one-time
 *   node tests/e2e/smoke.cjs                                          # BASE_URL=... to override
 *
 * It does NOT verify RLS or real auth: those must be checked against the real project.
 */
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:3111';
const NOTES = [
    { id: 1, user_id: 'u1', title: 'Greeting', content: 'Hi {{customer}},\nThanks for reaching out.', tags: ['Billing', 'refund'], is_pinned: true, usage_count: 2, created_at: '2026-01-01T00:00:00Z' },
    { id: 2, user_id: 'u1', title: 'Plain', content: 'No variables here', tags: ['billing'], is_pinned: false, usage_count: 0, created_at: '2026-01-02T00:00:00Z' },
    { id: 3, user_id: 'u1', title: 'Shipping', content: 'Your parcel is on its way', tags: ['shipping'], is_pinned: false, usage_count: 0, created_at: '2026-01-03T00:00:00Z' },
];

const results = [];
const check = (name, ok, detail = '') => {
    results.push({ name, ok });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`);
};
const jwt = () => {
    const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`;
};

async function open(browser, { notes = NOTES, width = 1280, height = 800, session = true, delay = 0 } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    const calls = [];
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
    await page.addInitScript(({ session, token }) => {
        window.__copied = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true });
        if (session) {
            localStorage.setItem('sb-example-auth-token', JSON.stringify({
                access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
                user: { id: 'u1', email: 'a@b.c', aud: 'authenticated', role: 'authenticated' },
            }));
        }
    }, { session, token: jwt() });
    await page.route('**/example.supabase.co/**', async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        calls.push({ method: req.method(), path: url.pathname, body: req.postData() });
        const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
        if (url.pathname.endsWith('/notes')) {
            if (req.method() === 'GET') { if (delay) await new Promise((r) => setTimeout(r, delay)); return route.fulfill({ status: 200, headers: h, body: JSON.stringify(notes) }); }
            return route.fulfill({ status: 204, headers: h, body: '' });
        }
        if (url.pathname.includes('/rpc/')) return route.fulfill({ status: 200, headers: h, body: '3' });
        if (url.pathname.endsWith('/signatures')) {
            if (req.method() === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ content: 'Best,\nMark' }) });
            return route.fulfill({ status: 204, headers: h, body: '' });
        }
        return route.fulfill({ status: 200, headers: h, body: '{}' });
    });
    return { ctx, page, calls, errors };
}

(async () => {
    const browser = await chromium.launch();

    // ---- desktop basics, loading + titles, a11y basics, CSP ----
    {
        const { ctx, page, errors } = await open(browser, { delay: 700 });
        await page.goto(BASE);
        await page.waitForSelector('.skeleton');
        check('loading skeletons shown while fetching', (await page.locator('.skeleton').count()) > 0);
        check('no login flash for signed-in user', (await page.locator('text=Agent Login').count()) === 0);
        await page.waitForSelector('.note-card');
        check('Library title', (await page.locator('h1.view-title').innerText()) === 'Library');
        await page.locator('.sidebar >> text=Favorites').click();
        check('Favorites title + only pinned', (await page.locator('h1.view-title').innerText()) === 'Favorites' && (await page.locator('.note-card').count()) === 1);
        check('html lang set', (await page.getAttribute('html', 'lang')) === 'en');
        check('dialogs/icon buttons have accessible names', (await page.locator('.card-actions button:not([aria-label])').count()) === 0);
        check('no console errors (incl. CSP violations)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // ---- tag menu ----
    {
        const { ctx, page } = await open(browser);
        await page.goto(BASE);
        await page.waitForSelector('.note-card');
        const items = await page.locator('.sidebar .tag-item').allInnerTexts();
        check('sidebar lists tags with counts (case-insensitive merge)', items.some((t) => /billing/i.test(t) && t.includes('2')) && items.length === 3, JSON.stringify(items));

        await page.locator('.sidebar .tag-item', { hasText: 'shipping' }).click();
        check('selecting a tag filters notes', (await page.locator('.note-card').count()) === 1 && (await page.locator('.note-card h2').innerText()) === 'Shipping');
        check('tag shows aria-pressed', (await page.locator('.sidebar .tag-item', { hasText: 'shipping' }).getAttribute('aria-pressed')) === 'true');
        check('active filter chip shown', (await page.locator('.filter-chip').count()) === 1);

        await page.locator('.sidebar .tag-item', { hasText: 'shipping' }).click();
        await page.locator('.sidebar .tag-item', { hasText: 'Billing' }).click();
        check('billing matches 2 notes', (await page.locator('.note-card').count()) === 2);
        await page.locator('.sidebar .tag-item', { hasText: 'refund' }).click();
        check('multi-select uses AND (billing + refund -> 1)', (await page.locator('.note-card').count()) === 1);
        await page.locator('.sidebar >> text=Clear (2)').click();
        check('clear resets filter', (await page.locator('.note-card').count()) === 3);

        await page.locator('.note-card', { hasText: 'Shipping' }).locator('.tag-chip').click();
        check('clicking a card tag chip filters', (await page.locator('.note-card').count()) === 1);
        await page.click('text=Clear all');

        await page.locator('.sidebar .tag-item', { hasText: 'shipping' }).click();
        await page.fill('.search-input', 'zzz');
        check('empty state when nothing matches', (await page.locator('.empty-state h2').innerText()) === 'No snippets match');
        await page.click('text=Clear search & tags');
        check('empty-state button clears search and tags', (await page.locator('.note-card').count()) === 3);

        await page.locator('.sidebar .tag-item', { hasText: 'shipping' }).click();
        await page.click('button[aria-label="Collapse sidebar"]');
        check('collapsed sidebar shows tags button with selected badge', (await page.locator('.sidebar button[title="Tags"] .nav-badge').innerText()) === '1');
        await page.locator('.sidebar button[title="Tags"]').click();
        check('collapsed tags button expands the sidebar', (await page.locator('.sidebar .tag-item').count()) === 3);
        await ctx.close();
    }

    // ---- copy flows ----
    {
        const { ctx, page, calls } = await open(browser);
        await page.goto(BASE);
        await page.waitForSelector('.note-card');
        await page.locator('.note-card', { hasText: 'Greeting' }).locator('.copy-action-btn').click();
        check('variable dialog has role=dialog and focuses first input', (await page.locator('[role=dialog]').count()) === 1 && (await page.evaluate(() => document.activeElement?.id)) === 'var-0');
        await page.keyboard.type('Dana');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(400);
        const copied = await page.evaluate(() => window.__copied);
        check('placeholders + signature copied', copied[0] === 'Hi Dana,\nThanks for reaching out.\n\nBest,\nMark', JSON.stringify(copied));
        check('usage increment uses the atomic RPC', calls.some((c) => c.path.includes('/rpc/increment_note_usage')));
        check('copy does not refetch the whole table', calls.filter((c) => c.method === 'GET' && c.path.endsWith('/notes')).length === 1);
        check('focus restored after dialog closes', await page.evaluate(() => document.activeElement?.className.includes('copy-action-btn')));

        await page.click('text=Quick Email');
        await page.fill('#quick-name', 'Priya');
        await page.fill('#quick-body', 'Your case is resolved.');
        await page.keyboard.press('Control+Enter');
        await page.waitForTimeout(300);
        const last = (await page.evaluate(() => window.__copied)).slice(-1)[0];
        check('Ctrl+Enter copies CURRENT quick email (stale-closure bug fixed)', last === 'Hi Priya,\n\nYour case is resolved.\n\nBest,\nMark', JSON.stringify(last));

        await page.click('text=Quick Email');
        await page.fill('#quick-body', 'draft text');
        await page.keyboard.press('Escape');
        await page.click('text=Quick Email');
        check('quick email draft survives Esc', (await page.inputValue('#quick-body')) === 'draft text');
        await ctx.close();
    }

    // ---- pin / delete / import ----
    {
        const { ctx, page, calls } = await open(browser);
        await page.goto(BASE);
        await page.waitForSelector('.note-card');
        await page.locator('.note-card', { hasText: 'Shipping' }).locator('[aria-label^="Add to favorites"]').click();
        check('pin is optimistic and reorders immediately', (await page.locator('.note-card h2').first().innerText()) !== 'Plain');
        await page.locator('.note-card', { hasText: 'Plain' }).locator('[aria-label^="Delete"]').click();
        check('delete asks for confirmation in an accessible dialog', (await page.locator('[role=dialog] >> text=Delete template?').count()) === 1);
        await page.click('[role=dialog] .danger-btn');
        await page.waitForTimeout(300);
        check('delete issued after confirm and card removed', calls.some((c) => c.method === 'DELETE') && (await page.locator('.note-card').count()) === 2);

        await page.locator('.sidebar >> text=Settings').click();
        const backup = JSON.stringify({ signature: 'New sig', notes: [
            { title: 'Greeting', content: 'Hi {{customer}},\nThanks for reaching out.' }, // duplicate
            { title: 'Imported', content: 'x', tags: ['a', 'A'], user_id: 'attacker' },
        ] });
        await page.setInputFiles('input[type=file]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
        await page.waitForTimeout(500);
        const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/notes'));
        const rows = post ? JSON.parse(post.body) : [];
        check('import skips duplicates, de-dupes tags, forces own user_id', rows.length === 1 && rows[0].user_id === 'u1' && rows[0].tags.length === 1, post && post.body);
        await ctx.close();
    }

    // ---- responsive ----
    for (const [w, h, name] of [[390, 800, 'mobile'], [820, 1000, 'tablet']]) {
        const { ctx, page } = await open(browser, { width: w, height: h });
        await page.goto(BASE);
        await page.waitForSelector('.note-card');
        const m = await page.evaluate(() => {
            const sb = document.querySelector('.sidebar').getBoundingClientRect();
            return { overflow: document.documentElement.scrollWidth > innerWidth, sbBottom: Math.round(sb.bottom), vh: innerHeight, sbW: Math.round(sb.width) };
        });
        check(`${name}: no horizontal overflow`, !m.overflow, JSON.stringify(m));
        if (name === 'mobile') {
            check('mobile: nav is a bottom bar', m.sbBottom === m.vh && m.sbW === 390, JSON.stringify(m));
            await page.locator('.sidebar button:has-text("Tags")').click();
            check('mobile: tags dialog lists VISIBLE tags', (await page.locator('[role=dialog] .tag-item:visible').count()) === 3);
            await page.locator('[role=dialog] .tag-item', { hasText: 'shipping' }).click();
            await page.locator('[role=dialog] >> text=Done').click();
            check('mobile: tag filter applies', (await page.locator('.note-card').count()) === 1);
            await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/mobile-after.png` : '/dev/null' });
        }
        await ctx.close();
    }

    // ---- tooltip inside viewport; empty state; login ----
    {
        const many = Array.from({ length: 6 }, (_, i) => ({ ...NOTES[1], id: 10 + i, title: 'N' + i, content: 'word '.repeat(60), tags: [] }));
        const { ctx, page } = await open(browser, { notes: many });
        await page.goto(BASE);
        await page.waitForSelector('.note-card');
        const n = await page.locator('.note-card').count();
        await page.locator('.note-card').nth(Math.min(2, n - 1)).hover();
        await page.waitForTimeout(150);
        const r = await page.evaluate(() => { const t = document.querySelector('.snippet-tooltip-preview'); const b = t && t.getBoundingClientRect(); return b && { l: b.left, r: b.right, vw: innerWidth }; });
        check('hover preview stays inside the window', !r || (r.l >= 0 && r.r <= r.vw), JSON.stringify(r));
        await ctx.close();
    }
    {
        const { ctx, page } = await open(browser, { notes: [] });
        await page.goto(BASE);
        await page.waitForSelector('.empty-state');
        check('empty library state with call to action', (await page.locator('.empty-state h2').innerText()) === 'Your library is empty');
        check('no-tags hint in sidebar', (await page.locator('.sidebar .tag-empty').count()) === 1);
        await ctx.close();
    }
    {
        const { ctx, page } = await open(browser, { session: false });
        await page.goto(BASE);
        await page.waitForSelector('text=Agent Login');
        const ac = await page.evaluate(() => [...document.querySelectorAll('input')].map((i) => i.autocomplete));
        check('login inputs have autocomplete + labels', ac.join() === 'username,current-password' && (await page.locator('label[for=login-email]').count()) === 1, ac.join());
        await ctx.close();
    }

    await browser.close();
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
