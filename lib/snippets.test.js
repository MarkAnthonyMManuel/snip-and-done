import { describe, it, expect } from 'vitest';
import {
    extractVars, applyVars, withSignature, buildQuickEmail, parseTags,
    collectTags, filterNotes, sortNotes, sanitizeImport, safeParseJSON, LIMITS,
} from './snippets';

describe('extractVars / applyVars', () => {
    it('finds unique, trimmed variables in order', () => {
        expect(extractVars('Hi {{ name }}, {{name}} and {{case_id}}')).toEqual(['name', 'case_id']);
    });
    it('returns [] for empty / nullish input', () => {
        expect(extractVars('')).toEqual([]);
        expect(extractVars(null)).toEqual([]);
        expect(extractVars('no vars { here }')).toEqual([]);
    });
    it('substitutes values and leaves [key] for blanks', () => {
        expect(applyVars('Hi {{name}}, case {{id}}', { name: ' Dana ' })).toBe('Hi Dana, case [id]');
    });
    it('does not interpret $ patterns in values', () => {
        expect(applyVars('Cost {{x}}', { x: '$& $1 $$' })).toBe('Cost $& $1 $$');
    });
});

describe('email building', () => {
    it('adds signature and trims', () => {
        expect(withSignature('Body', 'Best,\nMark')).toBe('Body\n\nBest,\nMark');
        expect(withSignature('Body', '')).toBe('Body');
    });
    it('defaults the customer name', () => {
        expect(buildQuickEmail({ name: '  ', body: ' Hello ', signature: 'Bye' })).toBe('Hi Customer,\n\nHello\n\nBye');
    });
});

describe('parseTags', () => {
    it('trims, drops empties and de-duplicates case-insensitively', () => {
        expect(parseTags(' Billing, billing ,, Refund ')).toEqual(['Billing', 'Refund']);
    });
    it('enforces length and count limits', () => {
        expect(parseTags('x'.repeat(100))[0]).toHaveLength(LIMITS.TAG);
        const many = Array.from({ length: 50 }, (_, i) => `t${i}`).join(',');
        expect(parseTags(many)).toHaveLength(LIMITS.TAGS_PER_NOTE);
    });
});

describe('tags menu helpers', () => {
    const notes = [
        { id: 1, title: 'A', content: 'x', tags: ['Billing', 'Refund'], is_pinned: true },
        { id: 2, title: 'B', content: 'y', tags: ['billing'], is_pinned: false },
        { id: 3, title: 'C', content: 'z', tags: [], is_pinned: false },
    ];
    it('collects counts case-insensitively, sorted by count then name', () => {
        expect(collectTags(notes)).toEqual([
            { key: 'billing', tag: 'Billing', count: 2 },
            { key: 'refund', tag: 'Refund', count: 1 },
        ]);
    });
    it('filters by ALL selected tags', () => {
        expect(filterNotes(notes, { selectedTags: ['billing'] }).map((n) => n.id)).toEqual([1, 2]);
        expect(filterNotes(notes, { selectedTags: ['billing', 'refund'] }).map((n) => n.id)).toEqual([1]);
    });
    it('combines view, tag and search filters', () => {
        expect(filterNotes(notes, { view: 'pinned', selectedTags: ['billing'] }).map((n) => n.id)).toEqual([1]);
        expect(filterNotes(notes, { search: 'REFUND' }).map((n) => n.id)).toEqual([1]);
        expect(filterNotes(notes, { search: 'nothing' })).toEqual([]);
    });
});

describe('sanitizeImport', () => {
    it('rejects unknown formats and oversized backups', () => {
        expect(sanitizeImport({ foo: 1 }).error).toBeTruthy();
        expect(sanitizeImport(new Array(LIMITS.IMPORT_NOTES + 1).fill({})).error).toMatch(/limit/);
    });
    it('keeps valid notes, drops invalid, skips duplicates of existing and within file', () => {
        const existing = [{ title: 'Dup', content: 'same' }];
        const r = sanitizeImport({
            signature: 'Sig',
            notes: [
                { title: 'Dup', content: 'same' },
                { title: 'New', content: 'c', tags: ['a', 'A', 'b'], usage_count: -5, is_pinned: 1, user_id: 'attacker', id: 99 },
                { title: 'New', content: 'c' },
                { title: '   ', content: 'c' },
                { title: 't', content: 5 },
                null,
            ],
        }, existing);
        expect(r.skippedDuplicates).toBe(2);
        expect(r.skippedInvalid).toBe(3);
        expect(r.signature).toBe('Sig');
        expect(r.notes).toEqual([{ title: 'New', content: 'c', tags: ['a', 'b'], is_pinned: true, usage_count: 0 }]);
        expect(r.notes[0]).not.toHaveProperty('user_id');
    });
    it('accepts a bare array backup', () => {
        expect(sanitizeImport([{ title: 'T', content: 'C' }]).notes).toHaveLength(1);
    });
});

describe('safeParseJSON', () => {
    it('reports invalid JSON', () => {
        expect(safeParseJSON('{').ok).toBe(false);
        expect(safeParseJSON('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    });
});

describe('sortNotes', () => {
    it('puts pinned first, then newest first, without mutating input', () => {
        const input = [
            { id: 1, is_pinned: false, created_at: '2026-01-01T00:00:00Z' },
            { id: 2, is_pinned: true, created_at: '2025-01-01T00:00:00Z' },
            { id: 3, is_pinned: false, created_at: '2026-06-01T00:00:00Z' },
        ];
        expect(sortNotes(input).map((n) => n.id)).toEqual([2, 3, 1]);
        expect(input.map((n) => n.id)).toEqual([1, 2, 3]);
    });
});
