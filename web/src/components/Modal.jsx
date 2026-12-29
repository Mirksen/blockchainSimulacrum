import { useLayoutEffect, useRef } from 'react';
import { late } from './workbench/lateMotion';
import './Modal.css';

// Native dialogs provide focus containment/restoration and nested-modal Escape
// handling without manually overriding the browser's keyboard behavior.
/**
 * @param {{ children: import('react').ReactNode, onClose: Function, label: string, leave?: 'leaveDialog' | 'leaveWallet' | null }} props
 *   `leave` is the way out in `workbench/moves/`, null for a window that moves out by itself.
 */
export function Modal({ children, onClose, label, leave = 'leaveDialog' }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        late(dialog, moves => moves.enterModal(dialog));
        return () => {
            late(dialog, moves => leave && moves[leave](dialog));
            // Close before React detaches the dialog so the browser restores opener focus.
            dialog.close();
        };
    }, [leave]);
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-noninteractive-element-interactions -- a click beside the dialog; Escape does the same through onCancel
    return <dialog ref={ref} className="modal-overlay" aria-label={label}
        onCancel={event => { event.stopPropagation(); event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        {children}
    </dialog>;
}
