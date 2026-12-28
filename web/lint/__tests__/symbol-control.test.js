import { testRule } from './testRule.js';

testRule('symbol-control', {
  good: [
    "<CloseButton aria-label={t('Close checks for this block')} onClick={close} />",
    '<button aria-label="Next block">→</button>',
    '<button aria-labelledby={id}>+</button>',
    '<button>Close</button>',
    '<button><PencilIcon /></button>',
    '<span>✕</span>',
    '<button>{label}</button>',
  ],
  bad: [
    { code: '<button className="modal-close-btn" onClick={onClose}>✕</button>', errors: [{ messageId: 'close' }, { messageId: 'name' }] },
    "<button type=\"button\" className=\"close-lens\" aria-label={t('Close checks for this block')} onClick={close}>×</button>",
    '<a href="/"><span>←</span></a>',
    '<div role="button" tabIndex={0}>+</div>',
  ],
});
