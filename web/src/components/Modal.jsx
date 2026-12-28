import { useLayoutEffect, useRef } from 'react';
import { late } from './workbench/lateMotion';
import './Modal.css';

// Native dialogs provide focus containment/restoration and nested-modal Escape
// handling without manually overriding the browser's keyboard behavior.
export function Modal({ children, onClose, label }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => {
            late(dialog, moves => moves.leaveDialog(dialog));
            // Close before React detaches the dialog so the browser restores opener focus.
            dialog.close();
        };
    }, []);
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-noninteractive-element-interactions -- a click beside the dialog; Escape does the same through onCancel
    return <dialog ref={ref} className="modal-overlay" aria-label={label}
        onCancel={event => { event.stopPropagation(); event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        {children}
    </dialog>;
}
