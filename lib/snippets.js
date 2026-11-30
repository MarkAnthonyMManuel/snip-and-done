// Pure helpers for snippets. No React or Supabase here so they are easy to test.

export const LIMITS = {
    TITLE: 200,
    CONTENT: 20000,
    TAG: 30,
    TAGS_PER_NOTE: 20,
    IMPORT_BYTES: 2 * 1024 * 1024,
    IMPORT_NOTES: 1000,
};

const VAR_RE = /\{\{\s*([^}]+?)\s*\}\}/g;

export function extractVars(text) {
    const matches = String(text ?? '').match(VAR_RE) ?? [];
    const vars = matches.map((m) => m.replace(/\{\{|\}\}/g, '').trim());
    return Array.from(new Set(vars));
}

export function applyVars(text, values) {
    return String(text ?? '').replace(VAR_RE, (_m, rawKey) => {
        const key = String(rawKey).trim();
        const v = String(values?.[key] ?? '').trim();
        return v !== '' ? v : `[${key}]`;
    });
}

export function withSignature(text, signature) {
    return `${text}\n\n${signature ?? ''}`.trim();
}

export function buildQuickEmail({ name, body, signature }) {
    const who = String(name ?? '').trim() || 'Customer';
    return `Hi ${who},\n\n${String(body ?? '').trim()}\n\n${signature ?? ''}`.trim();
}

/** Split a comma separated string into unique (case-insensitive), trimmed, length-limited tags. */
export function parseTags(raw) {
    const seen = new Set();
    const out = [];
    for (const part of String(raw ?? '').split(',')) {
        const t = part.trim().slice(0, LIMITS.TAG);
        const k = t.toLowerCase();
        if (!t || seen.has(k)) continue;
        seen.add(k);
        out.push(t);
        if (out.length >= LIMITS.TAGS_PER_NOTE) break;
    }
    return out;
}

/** All tags across notes with counts. Case-insensitive grouping, first-seen casing is displayed. */
export function collectTags(notes) {
    const map = new Map();
    for (const n of notes ?? []) {
        for (const t of n.tags ?? []) {
            const k = String(t).toLowerCase();
            const cur = map.get(k);
            if (cur) cur.count += 1;
            else map.set(k, { key: k, tag: String(t), count: 1 });
        }
    }
    return Array.from(map.values()).sort(
        (a, b) => b.count - a.count || a.tag.localeCompare(b.tag)
    );
}

/** view: 'notes' | 'pinned'. selectedTags: lowercase keys; a note must have ALL of them. */
export function filterNotes(notes, { view = 'notes', search = '', selectedTags = [] } = {}) {
    const q = String(search).trim().toLowerCase();
    return (notes ?? []).filter((n) => {
        if (view === 'pinned' && !n.is_pinned) return false;
        if (selectedTags.length) {
            const have = new Set((n.tags ?? []).map((t) => String(t).toLowerCase()));
            if (!selectedTags.every((t) => have.has(t))) return false;
        }
        if (!q) return true;
        const hay = [n.title ?? '', n.content ?? '', ...(n.tags ?? [])].join(' ').toLowerCase();
        return hay.includes(q);
    });
}

/** Same order as the server query: pinned first, then newest first. */
export function sortNotes(notes) {
    return [...(notes ?? [])].sort(
        (a, b) =>
            Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)) ||
            (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)
    );
}

export function safeParseJSON(raw) {
    try {
        return { ok: true, value: JSON.parse(raw) };
    } catch {
        return { ok: false, error: 'Invalid JSON file.' };
    }
}

export const noteKey = (n) => `${String(n.title).trim()}\u0000${n.content}`;

/**
 * Validate a parsed backup and return only safe rows.
 * Returns { notes, signature, skippedInvalid, skippedDuplicates } or { error }.
 */
export function sanitizeImport(value, existingNotes = []) {
    const incoming = Array.isArray(value?.notes) ? value.notes : Array.isArray(value) ? value : null;
    if (!incoming) return { error: 'Backup format not recognized.' };
    if (incoming.length > LIMITS.IMPORT_NOTES) {
        return { error: `Backup has ${incoming.length} notes; the limit is ${LIMITS.IMPORT_NOTES}.` };
    }

    const known = new Set((existingNotes ?? []).map(noteKey));
    const notes = [];
    let skippedInvalid = 0;
    let skippedDuplicates = 0;

    for (const n of incoming) {
        const valid =
            n &&
            typeof n.title === 'string' &&
            typeof n.content === 'string' &&
            n.title.trim() !== '' &&
            n.title.length <= LIMITS.TITLE &&
            n.content.length <= LIMITS.CONTENT;
        if (!valid) {
            skippedInvalid += 1;
            continue;
        }
        const key = noteKey(n);
        if (known.has(key)) {
            skippedDuplicates += 1;
            continue;
        }
        known.add(key);
        notes.push({
            title: n.title.trim(),
            content: n.content,
            tags: parseTags(Array.isArray(n.tags) ? n.tags.join(',') : ''),
            is_pinned: Boolean(n.is_pinned),
            usage_count: Number.isFinite(n.usage_count) && n.usage_count >= 0 ? Math.floor(n.usage_count) : 0,
        });
    }

    const signature = typeof value?.signature === 'string' ? value.signature : null;
    return { notes, signature, skippedInvalid, skippedDuplicates };
}
