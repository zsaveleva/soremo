import type { Scenario, ScenarioVariant } from '../../api/types';
import { Download } from 'lucide-react';
import { Button, Table } from '../../design/components';
import { formatArea, formatNumber, formatPercent, formatRubRange, formatYearsRange } from '../../lib/format';
import { ZoningBar } from '../reports/ZoningBar';
import { downloadComparison } from './exportComparison';
import s from './Workshop.module.css';

type Props = { original: Scenario; variants: ScenarioVariant[]; exportable?: boolean };

export function VariantComparison({ original, variants, exportable }: Props) {
  const rows = [{ id: 'original', name: 'Исходный сценарий', scenario: original }, ...variants];
  return <>
    {exportable && <div className={s.exportActions} data-no-print><Button size="sm" icon={Download} onClick={() => downloadComparison(original, variants)}>Скачать сравнение CSV</Button><span className={s.note}>ТЭП, экономика и доли зон. Открывается в Excel.</span></div>}
    <Table rows={rows} rowKey={(v) => v.id} columns={[
    { key: 'n', header: 'Вариант', width: '30%', render: (v) => <div className={s.variantName}>
      <strong>{v.name}</strong><span>{v.scenario.title}</span>
      {v.id !== 'original' && v.scenario.assumptions && <span className={s.assumptions}>
        Ремонт {formatNumber(v.scenario.assumptions.capex_per_m2_rub)} ₽/м², аренда {formatNumber(v.scenario.assumptions.rent_rub_m2_month)} ₽/м² в месяц,
        заполнение {formatPercent(v.scenario.assumptions.occupancy)}, чистый доход {formatPercent(v.scenario.assumptions.noi_share)} выручки.
      </span>}
    </div> },
    { key: 'a', header: 'Арендопригодная площадь', numeric: true, render: (v) => formatArea(v.scenario.tep.after.area_rentable_m2) },
    { key: 'c', header: 'Капвложения', numeric: true, render: (v) => formatRubRange(v.scenario.economics.capex_rub) },
    { key: 'r', header: 'Выручка в год', numeric: true, render: (v) => formatRubRange(v.scenario.economics.revenue_year_rub) },
    { key: 'p', header: 'Окупаемость', numeric: true, render: (v) => formatYearsRange(v.scenario.economics.payback_years) },
  ]} />
    <details className={s.zoningDetails} open={true}>
      <summary>Зонирование сравниваемых вариантов</summary>
      <div className={s.zoningComparison}>{rows.map((v) => <section key={v.id}><h3>{v.name}</h3><ZoningBar zoning={v.scenario.zoning} area={v.scenario.tep.after.area_total_m2} /></section>)}</div>
    </details>
  </>;
}
