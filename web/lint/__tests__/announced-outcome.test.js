import { testRule } from './testRule.js';

testRule('announced-outcome', {
  good: [
    '<form>{error && <p role="alert">{error}</p>}</form>',
    '<form>{success ? <p role="status">Sent</p> : null}</form>',
    '<div aria-live="polite">{error && <p>{error}</p>}</div>',
    '<form>{error && <div><Icon /><p role="alert">{error}</p></div>}</form>',
    // Nothing to read out.
    '<button>{copied && <CheckIcon />}</button>',
    '<p>{failed && <span aria-hidden="true">failed</span>}</p>',
    // A part of the page that is simply there or not.
    '<div>{open && <p>Details</p>}</div>',
  ],
  bad: [
    '<form>{error && (<div className="validation-status validation-invalid mb-md"><span>{error}</span></div>)}</form>',
    '<form>{success && <div className="validation-status validation-valid mb-md">{success}</div>}</form>',
    '<div>{state.error ? <p>{state.error}</p> : <Chart />}</div>',
    '<div>{open && result?.failed && <p>Try again</p>}</div>',
  ],
});
