import React, { useRef, useState } from 'react';
import { Bookmark, Copy, Edit3, Trash2 } from 'lucide-react';

export default function NoteCard({ note, selectedTags, onPin, onEdit, onDelete, onCopy, onToggleTag }) {
    const ref = useRef(null);
    const [preview, setPreview] = useState(null); // null | 'side-right' | 'side-left'

    const showPreview = () => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        // Flip to the left when the preview would run off the right edge of the window.
        setPreview(r.right + 12 + 320 > window.innerWidth ? 'side-left' : 'side-right');
    };

    return (
        <article
            ref={ref}
            className={`note-card ${note.is_pinned ? 'pinned' : ''}`}
            onMouseEnter={showPreview}
            onMouseLeave={() => setPreview(null)}
        >
            <div className="card-top">
                <h2>{note.title}</h2>
                <div className="card-actions">
                    <button
                        type="button"
                        onClick={() => onPin(note)}
                        className={note.is_pinned ? 'is-pinned' : ''}
                        aria-pressed={Boolean(note.is_pinned)}
                        aria-label={`${note.is_pinned ? 'Remove from favorites' : 'Add to favorites'}: ${note.title}`}
                    >
                        <Bookmark size={16} aria-hidden="true" fill={note.is_pinned ? 'currentColor' : 'none'} />
                    </button>
                    <button type="button" onClick={() => onEdit(note)} aria-label={`Edit ${note.title}`}>
                        <Edit3 size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className="text-red" onClick={() => onDelete(note)} aria-label={`Delete ${note.title}`}>
                        <Trash2 size={16} aria-hidden="true" />
                    </button>
                </div>
            </div>

            <p className="card-body">{note.content}</p>

            <div className="card-bottom">
                <div className="tag-list">
                    {(note.tags ?? []).map((t) => {
                        const key = String(t).toLowerCase();
                        return (
                            <button
                                key={key}
                                type="button"
                                className="tag-chip"
                                aria-pressed={selectedTags.includes(key)}
                                aria-label={`Filter by tag ${t}`}
                                onClick={() => onToggleTag(key)}
                            >
                                {t}
                            </button>
                        );
                    })}
                </div>

                <button type="button" className="copy-action-btn" onClick={() => onCopy(note)} aria-label={`Copy ${note.title}`}>
                    <Copy size={16} aria-hidden="true" /> Copy
                </button>
            </div>

            {preview && (
                <div className={`snippet-tooltip-preview ${preview}`} aria-hidden="true">
                    <div className="snippet-tooltip-title">{note.title}</div>
                    <div className="snippet-tooltip-body">{note.content}</div>
                </div>
            )}
        </article>
    );
}
