import React, { useMemo, useState } from 'react';
import {
    LayoutDashboard, Bookmark, Settings as SettingsIcon, Sun, Moon, LogOut,
    ChevronLeft, ChevronRight, Tag,
} from 'lucide-react';

/** Multi-select tag list (used in the sidebar and in the mobile tags dialog). */
export function TagList({ tags, selectedTags, onToggle, onClear, showHeader = true }) {
    const [filter, setFilter] = useState('');
    const visible = useMemo(() => {
        const q = filter.trim().toLowerCase();
        return q ? tags.filter((t) => t.key.includes(q)) : tags;
    }, [tags, filter]);

    return (
        <div className="tag-section">
            {showHeader && (
                <div className="tag-section-head">
                    <h2 className="tag-section-title"><Tag size={14} aria-hidden="true" /> Tags</h2>
                    {selectedTags.length > 0 && (
                        <button type="button" className="link-btn" onClick={onClear}>
                            Clear ({selectedTags.length})
                        </button>
                    )}
                </div>
            )}

            {tags.length > 10 && (
                <input
                    className="tag-search"
                    type="search"
                    placeholder="Find a tag..."
                    aria-label="Find a tag"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                />
            )}

            {tags.length === 0 ? (
                <p className="tag-empty">No tags yet. Add tags when you edit a template.</p>
            ) : (
                <ul className="tag-list-menu">
                    {visible.map(({ key, tag, count }) => (
                        <li key={key}>
                            <button
                                type="button"
                                className="tag-item"
                                aria-pressed={selectedTags.includes(key)}
                                onClick={() => onToggle(key)}
                            >
                                <span className="tag-name"><span aria-hidden="true">#</span>{tag}</span>
                                <span className="tag-count" aria-label={`${count} snippets`}>{count}</span>
                            </button>
                        </li>
                    ))}
                    {visible.length === 0 && <li className="tag-empty">No matching tags.</li>}
                </ul>
            )}
        </div>
    );
}

export default function Sidebar({
    view, setView, collapsed, setCollapsed, isDark, onToggleTheme, onLogout,
    tags, selectedTags, onToggleTag, onClearTags, onOpenTagsDialog,
}) {
    const nav = (id, label, Icon) => (
        <button
            type="button"
            className={`nav-btn ${view === id ? 'active' : ''}`}
            aria-current={view === id ? 'page' : undefined}
            aria-label={collapsed ? label : undefined}
            title={collapsed ? label : undefined}
            onClick={() => setView(id)}
        >
            <Icon size={18} aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
        </button>
    );

    return (
        <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
            <div className="logo-container">
                <div className="logo" aria-label="Snip and Done">
                    {collapsed ? <span>S</span> : <>SNIP<span>&</span>DONE</>}
                </div>
                <button
                    type="button"
                    className="collapse-toggle"
                    onClick={() => setCollapsed((v) => !v)}
                    aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    aria-expanded={!collapsed}
                >
                    {collapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
                </button>
            </div>

            <nav className="nav-group" aria-label="Main">
                {nav('notes', 'Library', LayoutDashboard)}
                {nav('pinned', 'Favorites', Bookmark)}

                {/* Mobile bottom bar: tags open in a dialog */}
                <button type="button" className="nav-btn mobile-only" onClick={onOpenTagsDialog}>
                    <Tag size={18} aria-hidden="true" />
                    <span>Tags</span>
                    {selectedTags.length > 0 && <span className="nav-badge">{selectedTags.length}</span>}
                </button>

                {nav('settings', 'Settings', SettingsIcon)}
            </nav>

            <div className="nav-divider" />

            {collapsed ? (
                <button
                    type="button"
                    className="nav-btn"
                    aria-label={`Tags${selectedTags.length ? `, ${selectedTags.length} selected` : ''}. Expand to choose`}
                    title="Tags"
                    onClick={() => setCollapsed(false)}
                >
                    <Tag size={18} aria-hidden="true" />
                    {selectedTags.length > 0 && <span className="nav-badge">{selectedTags.length}</span>}
                </button>
            ) : (
                <nav className="tag-section" aria-label="Tags">
                    <TagList tags={tags} selectedTags={selectedTags} onToggle={onToggleTag} onClear={onClearTags} />
                </nav>
            )}

            <div className="nav-divider" />

            <div className="nav-bottom">
                <button
                    type="button"
                    className="nav-btn"
                    onClick={onToggleTheme}
                    aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                    title={collapsed ? 'Theme' : undefined}
                >
                    {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
                    {!collapsed && <span>Theme</span>}
                </button>
                <button
                    type="button"
                    className="nav-btn logout-red"
                    onClick={onLogout}
                    aria-label={collapsed ? 'Sign out' : undefined}
                    title={collapsed ? 'Sign out' : undefined}
                >
                    <LogOut size={18} aria-hidden="true" />
                    {!collapsed && <span>Sign Out</span>}
                </button>
            </div>
        </aside>
    );
}
