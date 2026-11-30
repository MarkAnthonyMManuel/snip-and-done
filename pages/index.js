import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
    Search, Plus, Copy, Save, Download, Upload, Mail, CheckCircle, AlertCircle, X,
} from 'lucide-react';
import {
    LIMITS, extractVars, applyVars, withSignature, buildQuickEmail, parseTags,
    collectTags, filterNotes, sortNotes, safeParseJSON, sanitizeImport,
} from '../lib/snippets';
import { copyText } from '../lib/clipboard';
import Modal from '../components/Modal';
import Sidebar, { TagList } from '../components/Sidebar';
import NoteCard from '../components/NoteCard';
import LoginScreen from '../components/LoginScreen';

function readInitialDark() {
    // Only the client reads this; the server render shows the loading screen, so there is no hydration mismatch.
    if (typeof window === 'undefined') return false;
    try {
        const stored = localStorage.getItem('dark_mode');
        if (stored !== null) return stored === 'true';
        return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
        return false;
    }
}

export default function SnipAndDone() {
    // ---- auth / theme ----
    const [authReady, setAuthReady] = useState(false);
    const [user, setUser] = useState(null);
    const userId = user?.id;
    const [isDark, setIsDark] = useState(readInitialDark);

    // ---- data ----
    const [notes, setNotes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [signature, setSignature] = useState('');
    const [sigDraft, setSigDraft] = useState('');

    // ---- ui ----
    const [view, setView] = useState('notes');
    const [search, setSearch] = useState('');
    const [selectedTagKeys, setSelectedTagKeys] = useState([]);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
    const [tagsDialogOpen, setTagsDialogOpen] = useState(false);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editingNote, setEditingNote] = useState(null);
    const [formError, setFormError] = useState('');
    const [isSavingNote, setIsSavingNote] = useState(false);
    const [isSavingSig, setIsSavingSig] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [varNote, setVarNote] = useState(null);
    const [varValues, setVarValues] = useState({});
    const varInputRefs = useRef([]);

    const [quickOpen, setQuickOpen] = useState(false);
    const [quickName, setQuickName] = useState('');
    const [quickBody, setQuickBody] = useState('');

    const [toasts, setToasts] = useState([]);
    const toastTimers = useRef(new Set());

    const notify = useCallback((message, kind = 'success') => {
        const id = `${Date.now()}-${Math.random()}`;
        setToasts((t) => [...t.slice(-2), { id, message, kind }]);
        const timer = setTimeout(() => {
            setToasts((t) => t.filter((x) => x.id !== id));
            toastTimers.current.delete(timer);
        }, kind === 'error' ? 6000 : 2500);
        toastTimers.current.add(timer);
    }, []);

    const resetSession = useCallback(() => {
        setNotes([]); setSignature(''); setSigDraft(''); setView('notes');
        setSelectedTagKeys([]); setSearch(''); setLoading(true); setLoadError('');
    }, []);

    // ---- bootstrap: session ----
    useEffect(() => {
        let active = true;
        supabase.auth.getSession()
            .then(({ data, error }) => {
                if (!active) return;
                if (!error) setUser(data.session?.user ?? null);
                setAuthReady(true);
            })
            .catch(() => active && setAuthReady(true));

        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
            setUser(session?.user ?? null);
            if (!session) resetSession(); // signed out or session expired: drop all cached data
            setAuthReady(true);
        });

        const timers = toastTimers.current;
        return () => {
            active = false;
            listener?.subscription?.unsubscribe?.();
            timers.forEach(clearTimeout);
        };
    }, [resetSession]);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', isDark);
    }, [isDark]);

    const toggleDarkMode = () => {
        const next = !isDark;
        setIsDark(next);
        try { localStorage.setItem('dark_mode', String(next)); } catch { /* ignore */ }
    };

    // ---- data loading ----
    const fetchSeq = useRef(0);
    const fetchNotes = useCallback(() => {
        if (!userId) return Promise.resolve();
        const seq = ++fetchSeq.current;
        return supabase
            .from('notes')
            .select('*')
            .eq('user_id', userId)
            .order('is_pinned', { ascending: false })
            .order('created_at', { ascending: false })
            .then(({ data, error }) => {
                if (seq !== fetchSeq.current) return; // a newer request superseded this one
                if (error) {
                    console.error(error);
                    setLoadError(error.message);
                } else {
                    setLoadError('');
                    setNotes(data ?? []);
                }
                setLoading(false);
            });
    }, [userId]);

    useEffect(() => {
        if (!userId) return;
        void fetchNotes();
        supabase.from('signatures').select('content').eq('user_id', userId).maybeSingle()
            .then(({ data, error }) => {
                if (error) return console.error(error);
                setSignature(data?.content ?? '');
                setSigDraft(data?.content ?? '');
            });
    }, [userId, fetchNotes]);

    // ---- tags ----
    const allTags = useMemo(() => collectTags(notes), [notes]);

    // Selections for tags that no longer exist (after an edit or delete) are ignored.
    const selectedTags = useMemo(
        () => (loading ? selectedTagKeys : selectedTagKeys.filter((k) => allTags.some((t) => t.key === k))),
        [selectedTagKeys, allTags, loading]
    );

    const toggleTag = (key) => {
        setSelectedTagKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
        if (view === 'settings') setView('notes');
    };
    const clearTags = () => setSelectedTagKeys([]);

    const filteredNotes = useMemo(
        () => filterNotes(notes, { view, search, selectedTags }),
        [notes, view, search, selectedTags]
    );
    const tagLabel = (key) => allTags.find((t) => t.key === key)?.tag ?? key;

    // ---- auth actions ----
    const handleLogin = async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return error ? error.message : '';
    };
    const handleLogout = async () => {
        await supabase.auth.signOut();
    };

    // ---- note actions ----
    const openEditor = (note = null) => {
        setEditingNote(note);
        setFormError('');
        setEditorOpen(true);
    };
    const closeEditor = () => {
        setEditorOpen(false);
        setEditingNote(null);
        setFormError('');
    };

    const handleSaveNote = async (e) => {
        e.preventDefault();
        if (!userId || isSavingNote) return;

        const form = new FormData(e.currentTarget);
        const title = String(form.get('title') ?? '').trim();
        const content = String(form.get('content') ?? '');
        const tags = parseTags(form.get('tags'));

        if (!title) return setFormError('Title is required.');
        if (!content.trim()) return setFormError('Content is required.');

        setIsSavingNote(true);
        setFormError('');
        try {
            const noteData = { title, content, tags, user_id: userId };
            const { error } = editingNote
                ? await supabase.from('notes').update(noteData).eq('id', editingNote.id).eq('user_id', userId)
                : await supabase.from('notes').insert([{ ...noteData, is_pinned: false, usage_count: 0 }]);
            if (error) throw error;

            closeEditor();
            notify(editingNote ? 'Template updated' : 'Template created');
            await fetchNotes();
        } catch (err) {
            console.error(err);
            setFormError(`Save failed: ${err?.message ?? 'Unknown error'}`);
        } finally {
            setIsSavingNote(false);
        }
    };

    const togglePin = async (note) => {
        const next = !note.is_pinned;
        setNotes((prev) => sortNotes(prev.map((n) => (n.id === note.id ? { ...n, is_pinned: next } : n))));
        const { error } = await supabase.from('notes').update({ is_pinned: next }).eq('id', note.id).eq('user_id', userId);
        if (error) {
            setNotes((prev) => sortNotes(prev.map((n) => (n.id === note.id ? { ...n, is_pinned: note.is_pinned } : n))));
            notify(`Could not update favorite: ${error.message}`, 'error');
        }
    };

    const confirmDelete = async () => {
        const note = deleteTarget;
        setDeleteTarget(null);
        if (!note) return;
        setNotes((prev) => prev.filter((n) => n.id !== note.id));
        const { error } = await supabase.from('notes').delete().eq('id', note.id).eq('user_id', userId);
        if (error) {
            notify(`Delete failed: ${error.message}`, 'error');
            await fetchNotes();
        } else {
            notify('Template deleted');
        }
    };

    // ---- copy flow ----
    const bumpUsage = async (note) => {
        setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, usage_count: (n.usage_count ?? 0) + 1 } : n)));
        // Atomic increment (migration 002). Falls back to read-modify-write if it is not installed yet.
        const { error } = await supabase.rpc('increment_note_usage', { note_id: note.id });
        if (!error) return;
        const { error: fallbackErr } = await supabase
            .from('notes')
            .update({ usage_count: (note.usage_count ?? 0) + 1 })
            .eq('id', note.id)
            .eq('user_id', userId);
        if (fallbackErr) console.error(fallbackErr);
    };

    const finalizeCopy = async (note, values) => {
        try {
            await copyText(withSignature(applyVars(note.content, values), signature));
        } catch (err) {
            console.error(err);
            notify('Could not copy. Check that the browser allows clipboard access.', 'error');
            return;
        }
        setVarNote(null);
        setVarValues({});
        notify('Copied to clipboard');
        void bumpUsage(note);
    };

    const handleCopyRequest = (note) => {
        const vars = extractVars(note.content);
        if (vars.length) {
            varInputRefs.current = [];
            setVarValues({});
            setVarNote({ ...note, vars });
        } else {
            void finalizeCopy(note, {});
        }
    };

    const onVarKeyDown = (e, index) => {
        if (e.key !== 'Enter') return;
        if (index < varNote.vars.length - 1) {
            e.preventDefault(); // move on instead of submitting early
            varInputRefs.current[index + 1]?.focus();
        }
    };

    // ---- quick email ----
    const copyQuickEmail = async () => {
        if (!quickBody.trim()) return notify('Write a message first.', 'error');
        try {
            await copyText(buildQuickEmail({ name: quickName, body: quickBody, signature }));
        } catch (err) {
            console.error(err);
            return notify('Could not copy. Check that the browser allows clipboard access.', 'error');
        }
        setQuickOpen(false);
        setQuickName('');
        setQuickBody('');
        notify('Email copied to clipboard');
    };

    // ---- settings ----
    const saveSignature = async () => {
        setIsSavingSig(true);
        const { error } = await supabase
            .from('signatures')
            .upsert({ user_id: userId, content: sigDraft }, { onConflict: 'user_id' });
        setIsSavingSig(false);
        if (error) return notify(`Signature save failed: ${error.message}`, 'error');
        setSignature(sigDraft);
        notify('Signature saved');
    };

    const exportData = () => {
        const payload = {
            exported_at: new Date().toISOString(),
            notes: notes.map(({ title, content, tags, is_pinned, usage_count, created_at }) => (
                { title, content, tags, is_pinned, usage_count, created_at }
            )),
            signature,
        };
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `snip_done_backup_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify('Backup downloaded');
    };

    const importData = async (e) => {
        const input = e.target;
        const file = input.files?.[0];
        try {
            if (!file || !userId) return;
            if (file.size > LIMITS.IMPORT_BYTES) {
                return notify(`File is too large (limit ${LIMITS.IMPORT_BYTES / 1024 / 1024} MB).`, 'error');
            }
            const parsed = safeParseJSON(await file.text());
            if (!parsed.ok) return notify(parsed.error, 'error');

            const result = sanitizeImport(parsed.value, notes);
            if (result.error) return notify(result.error, 'error');

            const skipped = [
                result.skippedDuplicates && `${result.skippedDuplicates} duplicate`,
                result.skippedInvalid && `${result.skippedInvalid} invalid`,
            ].filter(Boolean).join(', ');

            if (!result.notes.length) {
                return notify(`Nothing new to import${skipped ? ` (${skipped} skipped)` : ''}.`, 'error');
            }

            const rows = result.notes.map((n) => ({ ...n, user_id: userId }));
            const { error } = await supabase.from('notes').insert(rows);
            if (error) return notify(`Import failed: ${error.message}`, 'error');

            let sigMsg = '';
            if (result.signature?.trim()) {
                const { error: sigErr } = await supabase
                    .from('signatures')
                    .upsert({ user_id: userId, content: result.signature }, { onConflict: 'user_id' });
                if (sigErr) sigMsg = ' Signature could not be restored.';
                else { setSignature(result.signature); setSigDraft(result.signature); }
            }

            await fetchNotes();
            notify(`Imported ${rows.length} snippet${rows.length === 1 ? '' : 's'}${skipped ? ` (${skipped} skipped)` : ''}.${sigMsg}`);
        } catch (err) {
            console.error(err);
            notify('Import failed. The file could not be read.', 'error');
        } finally {
            input.value = ''; // allow re-selecting the same file
        }
    };

    // ---- render ----
    if (!authReady) return <div className="boot" role="status">Loading...</div>;

    if (!user) {
        return (
            <div className="app-shell">
                <LoginScreen onLogin={handleLogin} />
            </div>
        );
    }

    const isLibraryView = view !== 'settings';
    const title = view === 'pinned' ? 'Favorites' : 'Library';
    const hasFilters = Boolean(search.trim()) || selectedTags.length > 0;
    const sigDirty = sigDraft !== signature;
    const quickPreview = buildQuickEmail({ name: quickName, body: quickBody, signature });

    return (
        <div className="app-shell">
            <a href="#main" className="skip-link">Skip to content</a>

            <Sidebar
                view={view}
                setView={setView}
                collapsed={isSidebarCollapsed}
                setCollapsed={setIsSidebarCollapsed}
                isDark={isDark}
                onToggleTheme={toggleDarkMode}
                onLogout={handleLogout}
                tags={allTags}
                selectedTags={selectedTags}
                onToggleTag={toggleTag}
                onClearTags={clearTags}
                onOpenTagsDialog={() => setTagsDialogOpen(true)}
            />

            <main id="main" tabIndex={-1} className={`main-content ${isSidebarCollapsed ? 'expanded' : ''}`}>
                {!isLibraryView ? (
                    <div>
                        <h1 className="view-title">Settings</h1>
                        <div className="settings-card" style={{ marginTop: 18 }}>
                            <div className="setting-item">
                                <label htmlFor="signature" className="field-label">Universal signature</label>
                                <textarea
                                    id="signature"
                                    className="sig-textarea"
                                    value={sigDraft}
                                    onChange={(e) => setSigDraft(e.target.value)}
                                    rows={6}
                                    maxLength={2000}
                                    aria-describedby="sig-hint"
                                />
                                <p id="sig-hint" className="field-hint">Appended to every snippet you copy and to Quick Email.</p>
                                <div className="action-row" style={{ marginTop: 12 }}>
                                    <button type="button" className="primary-btn" disabled={isSavingSig || !sigDirty} onClick={saveSignature}>
                                        <Save size={18} aria-hidden="true" /> {isSavingSig ? 'Saving...' : 'Save signature'}
                                    </button>
                                    {sigDirty && <span className="dirty-note">Unsaved changes</span>}
                                </div>
                            </div>

                            <div className="setting-item border-top">
                                <span className="field-label">Backup &amp; recovery</span>
                                <div className="action-row">
                                    <button type="button" className="outline-btn" onClick={exportData}>
                                        <Download size={18} aria-hidden="true" /> Export JSON
                                    </button>
                                    <label className="outline-btn" style={{ cursor: 'pointer' }}>
                                        <Upload size={18} aria-hidden="true" /> Import backup
                                        <input type="file" className="sr-only" accept=".json,application/json" onChange={importData} />
                                    </label>
                                </div>
                                <p className="field-hint">Import skips snippets that already exist (same title and content).</p>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div>
                        <header className="main-header">
                            <div>
                                <h1 className="view-title">{title}</h1>
                                <p className="view-sub" aria-live="polite">
                                    {loading ? 'Loading...' : `${filteredNotes.length} of ${view === 'pinned' ? notes.filter((n) => n.is_pinned).length : notes.length} snippets`}
                                </p>
                            </div>
                            <div className="header-actions">
                                <button type="button" className="outline-btn" onClick={() => setQuickOpen(true)}>
                                    <Mail size={18} aria-hidden="true" /> Quick Email
                                </button>
                                <button type="button" className="primary-btn" onClick={() => openEditor()}>
                                    <Plus size={20} aria-hidden="true" /> New Template
                                </button>
                            </div>
                        </header>

                        <div className="search-box">
                            <Search className="search-icon" size={20} aria-hidden="true" />
                            <input
                                className="search-input"
                                type="search"
                                aria-label="Search snippets"
                                placeholder="Search title, content, tags..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>

                        {selectedTags.length > 0 && (
                            <div className="filter-bar" role="group" aria-label="Active tag filters">
                                <span className="filter-label">Tags:</span>
                                {selectedTags.map((k) => (
                                    <button key={k} type="button" className="filter-chip" onClick={() => toggleTag(k)} aria-label={`Remove tag filter ${tagLabel(k)}`}>
                                        #{tagLabel(k)} <X size={14} aria-hidden="true" />
                                    </button>
                                ))}
                                <button type="button" className="link-btn" onClick={clearTags}>Clear all</button>
                            </div>
                        )}

                        {loadError && (
                            <div className="error-banner" role="alert">
                                <span>Could not load your snippets: {loadError}</span>
                                <button type="button" className="outline-btn" onClick={() => { setLoading(true); void fetchNotes(); }}>Retry</button>
                            </div>
                        )}

                        <div className="notes-grid" aria-busy={loading}>
                            {loading && !loadError && Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton" aria-hidden="true" />)}

                            {!loading && !loadError && filteredNotes.length === 0 && (
                                <div className="empty-state">
                                    {hasFilters ? (
                                        <>
                                            <h2>No snippets match</h2>
                                            <p>Try a different search or remove a tag filter.</p>
                                            <button type="button" className="outline-btn" style={{ margin: '0 auto' }} onClick={() => { setSearch(''); clearTags(); }}>
                                                Clear search &amp; tags
                                            </button>
                                        </>
                                    ) : view === 'pinned' ? (
                                        <>
                                            <h2>No favorites yet</h2>
                                            <p>Use the bookmark icon on a snippet to keep it here for quick access.</p>
                                        </>
                                    ) : (
                                        <>
                                            <h2>Your library is empty</h2>
                                            <p>Create your first template. Use {'{{placeholders}}'} for parts you fill in each time.</p>
                                            <button type="button" className="primary-btn" style={{ margin: '0 auto' }} onClick={() => openEditor()}>
                                                <Plus size={18} aria-hidden="true" /> New Template
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}

                            {!loading && filteredNotes.map((note) => (
                                <NoteCard
                                    key={note.id}
                                    note={note}
                                    selectedTags={selectedTags}
                                    onPin={togglePin}
                                    onEdit={openEditor}
                                    onDelete={setDeleteTarget}
                                    onCopy={handleCopyRequest}
                                    onToggleTag={toggleTag}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </main>

            {/* Placeholder values */}
            {varNote && (
                <Modal title="Fill placeholders" onClose={() => setVarNote(null)}>
                    <p className="modal-hint">Enter moves to the next field. Enter on the last field copies. Esc closes.</p>
                    <form onSubmit={(e) => { e.preventDefault(); void finalizeCopy(varNote, varValues); }}>
                        {varNote.vars.map((v, i) => (
                            <div key={v} className="field">
                                <label htmlFor={`var-${i}`}>{v}</label>
                                <input
                                    id={`var-${i}`}
                                    ref={(el) => { varInputRefs.current[i] = el; }}
                                    data-autofocus={i === 0 ? '' : undefined}
                                    value={varValues[v] ?? ''}
                                    onChange={(e) => setVarValues((prev) => ({ ...prev, [v]: e.target.value }))}
                                    onKeyDown={(e) => onVarKeyDown(e, i)}
                                    placeholder={`Enter ${v}`}
                                    autoComplete="off"
                                />
                            </div>
                        ))}
                        <div className="modal-actions">
                            <button type="button" className="outline-btn" onClick={() => setVarNote(null)}>Cancel</button>
                            <button type="submit" className="primary-btn"><Copy size={18} aria-hidden="true" /> Finalize &amp; copy</button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* Create / edit */}
            {editorOpen && (
                <Modal title={editingNote ? 'Edit template' : 'New template'} onClose={closeEditor} backdropClose={false}>
                    <form onSubmit={handleSaveNote}>
                        <div className="field">
                            <label htmlFor="edit-title">Title</label>
                            <input id="edit-title" name="title" defaultValue={editingNote?.title ?? ''} required maxLength={LIMITS.TITLE} data-autofocus />
                        </div>
                        <div className="field">
                            <label htmlFor="edit-tags">Tags (comma separated)</label>
                            <input id="edit-tags" name="tags" defaultValue={(editingNote?.tags ?? []).join(', ')} placeholder="e.g. onboarding, billing, follow-up" />
                        </div>
                        <div className="field">
                            <label htmlFor="edit-content">Content</label>
                            <textarea
                                id="edit-content" name="content" rows={10} required maxLength={LIMITS.CONTENT}
                                defaultValue={editingNote?.content ?? ''}
                                placeholder="Use variables like {{customer_name}}"
                            />
                        </div>
                        {formError && <p className="auth-error" role="alert">{formError}</p>}
                        <div className="modal-actions">
                            <button type="button" className="outline-btn" onClick={closeEditor}>Cancel</button>
                            <button type="submit" className="primary-btn" disabled={isSavingNote}>
                                <Save size={18} aria-hidden="true" /> {isSavingNote ? 'Saving...' : 'Save'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* Delete confirmation */}
            {deleteTarget && (
                <Modal title="Delete template?" onClose={() => setDeleteTarget(null)}>
                    <p>
                        &ldquo;{deleteTarget.title}&rdquo; will be permanently deleted. This cannot be undone.
                        Use Settings &rarr; Export first if you want a backup.
                    </p>
                    <div className="modal-actions">
                        <button type="button" className="outline-btn" data-autofocus onClick={() => setDeleteTarget(null)}>Cancel</button>
                        <button type="button" className="primary-btn danger-btn" onClick={confirmDelete}>Delete</button>
                    </div>
                </Modal>
            )}

            {/* Quick email: draft is kept if you close it; cleared after a successful copy */}
            {quickOpen && (
                <Modal title="Quick Email" wide onClose={() => setQuickOpen(false)} backdropClose={false}>
                    <div
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                e.preventDefault();
                                void copyQuickEmail();
                            }
                        }}
                    >
                        <p className="modal-hint">Ctrl+Enter copies. Your draft is kept if you close this window.</p>
                        <div className="field">
                            <label htmlFor="quick-name">Customer name</label>
                            <input id="quick-name" value={quickName} onChange={(e) => setQuickName(e.target.value)} placeholder="e.g. John" autoComplete="off" data-autofocus />
                        </div>
                        <div className="field">
                            <label htmlFor="quick-body">Email body</label>
                            <textarea id="quick-body" rows={7} value={quickBody} onChange={(e) => setQuickBody(e.target.value)} placeholder="Type your email message here..." />
                        </div>
                        <div className="field">
                            <span className="field-label">Preview</span>
                            <div className="email-preview" aria-live="polite">{quickPreview}</div>
                        </div>
                        <div className="modal-actions">
                            <button type="button" className="link-btn" onClick={() => { setQuickName(''); setQuickBody(''); }}>Clear draft</button>
                            <button type="button" className="outline-btn" onClick={() => setQuickOpen(false)}>Close</button>
                            <button type="button" className="primary-btn" onClick={copyQuickEmail}>
                                <Copy size={18} aria-hidden="true" /> Copy full email
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* Tags dialog (mobile bottom bar) */}
            {tagsDialogOpen && (
                <Modal title="Filter by tag" onClose={() => setTagsDialogOpen(false)}>
                    <TagList
                        tags={allTags}
                        selectedTags={selectedTags}
                        onToggle={(k) => { toggleTag(k); }}
                        onClear={clearTags}
                        showHeader={false}
                    />
                    <div className="modal-actions">
                        {selectedTags.length > 0 && <button type="button" className="link-btn" onClick={clearTags}>Clear ({selectedTags.length})</button>}
                        <button type="button" className="primary-btn" onClick={() => setTagsDialogOpen(false)}>Done</button>
                    </div>
                </Modal>
            )}

            <div className="toast-region" role="status" aria-live="polite">
                {toasts.map((t) => (
                    <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>
                        {t.kind === 'error' ? <AlertCircle size={16} aria-hidden="true" /> : <CheckCircle size={16} aria-hidden="true" />}
                        {t.message}
                    </div>
                ))}
            </div>
        </div>
    );
}
