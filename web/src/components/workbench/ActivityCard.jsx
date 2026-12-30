import { TxPath } from './TxPath';
import './cardKit.css';
import { locale, t } from '../../i18n.js';
import { formatAmount } from './blockView';
import { term } from '../../lib/hints/stepped';
import './ActivityCard.css';

// Activity card (web/DESIGN.md, "Card grid": only on tall screens). Recent
// confirmed transactions on the left, block times on the right.
// confirmed:  [{ blockIndex, tx or label, amount }]  newest first; label like "Coinbase → Lars",
//             amount a number or a ready string ("0.60 each")
// blockTimes: [{ index, seconds }]             newest first
// targetSeconds: the target block time

const decimal = text => locale() === 'de' ? text.replace('.', ',') : text;
const secondsText = value => `${decimal(Number(value).toFixed(1))}\u00a0s`;

function activityLabel(label) {
  if (label === '1 transfer') return t('1 transfer');
  const transfers = String(label).match(/^(\d+) transfers$/);
  // eslint-disable-next-line pow/plural-by-count -- the singular has its own label, two lines above
  return transfers ? t('{count} transfers', { count: transfers[1] }) : label;
}

function activityAmount(value) {
  if (typeof value === 'number') return decimal(formatAmount(value));
  const each = String(value).match(/^([\d.]+) each$/);
  return each ? t('{amount} each', { amount: decimal(each[1]) }) : formatAmount(value);
}

export function ActivityCard({ people, confirmed = [], blockTimes = [], targetSeconds = 10 }) {
  const times = blockTimes.filter(time => Number.isFinite(Number(time.seconds)));
  const average = times.length ? times.reduce((sum, time) => sum + Number(time.seconds), 0) / times.length : null;
  const scale = Math.max(targetSeconds || 0, ...times.map(time => Number(time.seconds)), 0.1);
  const target = decimal(String(targetSeconds));
  const pct = value => `${Math.min(100, (value / scale) * 100)}%`;
  const blocks = new Set(confirmed.map(c => c.blockIndex));
  return (
    <section className="card-kit activity-card" aria-label={t('Activity')}>
      <div className="activity-card-cols">
        <div className="activity-card-col">
          <div className="card-kit-head">
            <h2 className="card-kit-title" {...term('activity.title')}>{t('Activity')}</h2>
            <span className="card-kit-t3 activity-card-sub">{t('recent confirmed transactions')}</span>
            <span className="card-kit-aside">{blocks.size === 1 ? t('last 1 block')
              : blocks.size ? t('last {count} blocks', { count: blocks.size }) : ''}</span>
          </div>
          <ul className="activity-card-list" aria-label={t('Recent confirmed transactions')}>
            {confirmed.length === 0 && <li className="card-kit-empty">{t('No confirmed transactions yet.')}<small>{t('Mine a block to confirm pending transactions.')}</small></li>}
            {confirmed.map((item, i) => (
              <li key={`${item.blockIndex}-${i}`} className="activity-card-row">
                <span className="activity-card-blk">#{item.blockIndex}</span>
                <span className="activity-card-what">{item.tx ? <TxPath tx={item.tx} people={people} /> : activityLabel(item.label)}</span>
                <span className="activity-card-amt">{activityAmount(item.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="activity-card-col is-times">
          <div className="card-kit-head">
            <h2 className="card-kit-title" {...term('activity.times')}>{t('Block times')}</h2>
            <span className="card-kit-aside">
              {average != null ? <>{t('avg')} <b>{secondsText(average)}</b> · </> : null}{t('target')} <b>{target}{'\u00a0'}s</b>
            </span>
          </div>
          <ul className="activity-card-list" aria-label={average != null
            ? t('Block times, scale 0 to {scale}, target {target} s, average {average}', { scale: secondsText(scale), target, average: secondsText(average) })
            : t('Block times, scale 0 to {scale}, target {target} s', { scale: secondsText(scale), target })}>
            {times.length === 0 && <li className="card-kit-empty">{t('No block times yet.')}<small>{t('Each mined block adds its time here.')}</small></li>}
            {times.map(time => {
              const value = Number(time.seconds);
              const over = targetSeconds && value > targetSeconds;
              return (
                <li key={time.index} className={`activity-card-row${over ? ' is-over' : ''}`}>
                  <span className="activity-card-blk">#{time.index}</span>
                  <span className="activity-card-bar" aria-hidden="true">
                    <span className="activity-card-bar-rail" />
                    <span className="activity-card-bar-fill" style={{ width: pct(value) }} />
                    {average != null && <span className="activity-card-bar-cp" style={{ left: pct(average) }} />}
                    {targetSeconds ? <span className="activity-card-bar-cp is-goal" style={{ left: `calc(${pct(targetSeconds)} - 1px)` }} /> : null}
                  </span>
                  <span className="activity-card-sec">{secondsText(value)}{over ? <span className="card-kit-sr"> {t('(over the target)')}</span> : null}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
