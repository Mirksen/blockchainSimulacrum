import './RoundButton.css';

export function CloseButton({ className = '', ...props }) {
  return (
    <button type="button" className={`round-button close-button ${className}`} {...props}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M4 4L14 14M14 4L4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );
}
