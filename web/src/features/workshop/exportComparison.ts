import type { Scenario, ScenarioVariant } from '../../api/types';

// Semicolons, UTF-8 BOM and decimal commas work with Russian Excel defaults.
// Protect names and titles from being interpreted as spreadsheet formulas.
function cell(value: string | number) {
  if (typeof value === 'number') return String(value).replace('.', ',');
  const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function comparisonCSV(original: Scenario, variants: ScenarioVariant[]) {
  const rows: (string | number)[][] = [[
    'Вариант', 'Функция', 'Общая площадь, м²', 'Арендопригодная площадь, м²', 'Этажей', 'Потребность в машино-местах',
    'Капвложения от, ₽', 'Капвложения до, ₽', 'Выручка в год от, ₽', 'Выручка в год до, ₽', 'Окупаемость от, лет', 'Окупаемость до, лет',
    'Ремонт, ₽/м²', 'Аренда, ₽/м² в месяц', 'Заполняемость, %', 'Чистый доход, %', 'Зонирование', 'Статус проверки',
  ]];
  for (const v of [{ name: 'Исходный сценарий', scenario: original }, ...variants]) {
    const sc = v.scenario;
    const a = sc.tep.after;
    const e = sc.economics;
    rows.push([v.name, sc.title, a.area_total_m2, a.area_rentable_m2, a.floors, a.parking,
      e.capex_rub.min, e.capex_rub.max, e.revenue_year_rub.min, e.revenue_year_rub.max, e.payback_years.min, e.payback_years.max,
      sc.assumptions?.capex_per_m2_rub ?? '', sc.assumptions?.rent_rub_m2_month ?? '',
      sc.assumptions ? Math.round(sc.assumptions.occupancy * 10000) / 100 : '',
      sc.assumptions ? Math.round(sc.assumptions.noi_share * 10000) / 100 : '',
      sc.zoning.map((z) => `${z.function}: ${Math.round(z.share * 10000) / 100}%`).join('; '),
      sc.feasibility?.status === 'restricted' ? 'Есть ограничение' : sc.feasibility?.status === 'feasible' ? 'Реализуемо по предварительной модели' : 'Нужна проверка']);
  }
  rows.push(['Предварительная оценка MockEngine. Зонирование — программа площадей, не планировка и не подтверждение соответствия нормам.']);
  return '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}

export function downloadComparison(original: Scenario, variants: ScenarioVariant[]) {
  const url = URL.createObjectURL(new Blob([comparisonCSV(original, variants)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'soremo-comparison.csv';
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
