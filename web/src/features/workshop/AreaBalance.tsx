import type { Scenario } from '../../api/types';
import { formatArea, formatNumber, formatPercent } from '../../lib/format';
import { ZoningBar } from '../reports/ZoningBar';
import s from './Workshop.module.css';

/** A space programme, not a floor plan: no room shapes are inferred from shares. */
export function AreaBalance({ scenario }: { scenario: Scenario }) {
  const a = scenario.tep.after;
  return <section className={s.balance} aria-labelledby="balance-title">
    <div className={s.sectionHead}><h3 id="balance-title">Баланс площадей</h3><span className={s.note}>Схема распределения, без планировки</span></div>
    <ZoningBar zoning={scenario.zoning} area={a.area_total_m2} />
    <dl className={s.areaMetrics} aria-label="ТЭП текущего варианта">
      <div><dt>Общая площадь</dt><dd>{formatArea(a.area_total_m2)}</dd></div>
      <div><dt>Арендопригодная</dt><dd>{formatArea(a.area_rentable_m2)}</dd></div>
      <div><dt>Эффективность площадей</dt><dd>{formatPercent(a.area_rentable_m2 / a.area_total_m2)}</dd></div>
      <div><dt>Этажей / машино-мест</dt><dd>{formatNumber(a.floors)} / {formatNumber(a.parking)}</dd></div>
    </dl>
    <p className={s.note}>Машино-места — оценка потребности модели; возможность размещения на участке не проверена.</p>
  </section>;
}
