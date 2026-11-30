import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE =
    'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Accessible dialog: role=dialog, labelled, Esc to close, focus trap, focus restore. */
export default function Modal({ title, onClose, children, wide = false, backdropClose = true }) {
    const titleId = useId();
    const panelRef = useRef(null);
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose; // always call the latest handler
    });

    useEffect(() => {
        const previouslyFocused = document.activeElement;
        const panel = panelRef.current;
        // Respect an autoFocus inside the dialog; otherwise focus the first control.
        if (panel && !panel.contains(document.activeElement)) {
            (panel.querySelector('[data-autofocus]') ?? panel.querySelector(FOCUSABLE))?.focus();
        }
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            document.body.style.overflow = prevOverflow;
            if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
        };
    }, []);

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            onCloseRef.current?.();
            return;
        }
        if (e.key !== 'Tab') return;
        const nodes = Array.from(panelRef.current?.querySelectorAll(FOCUSABLE) ?? []);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    };

    return (
        <div
            className="overlay"
            onMouseDown={(e) => {
                if (backdropClose && e.target === e.currentTarget) onCloseRef.current?.();
            }}
        >
            <div
                ref={panelRef}
                className={`modal ${wide ? 'wide' : ''}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                onKeyDown={onKeyDown}
            >
                <div className="modal-header">
                    <h2 id={titleId}>{title}</h2>
                    <button className="icon-btn" type="button" onClick={onClose} aria-label="Close dialog">
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}
