import type { Scenario } from '../../api/types';
import { Field, Input } from '../../design/components';
import { formatPercent } from '../../lib/format';
import s from './Workshop.module.css';

export function zoningValues(zoning: Scenario['zoning']) {
  return zoning.slice(0, -1).map((z) => String(Math.round(z.share * 10000) / 100));
}

export function zoningRequest(values: string[]) {
  const functional = values.map((v) => Number(v) / 100);
  return [...functional, Math.round((1 - functional.reduce((a, b) => a + b, 0)) * 1e8) / 1e8];
}

export function validZoning(values: string[]) {
  const shares = zoningRequest(values);
  const common = shares.at(-1)!;
  return values.every((v) => v.trim() && Number.isFinite(Number(v)) && Number(v) >= 1 && Number(v) <= 100) && common >= 0.05 && common <= 0.6;
}

export function ZoningEditor({ zoning, values, onChange, disabled }: {
  zoning: Scenario['zoning']; values: string[]; onChange: (values: string[]) => void; disabled: boolean;
}) {
  const common = zoningRequest(values).at(-1)!;
  return <fieldset className={s.zoningEditor} disabled={disabled}>
    <legend>Функциональное зонирование</legend>
    <p className={s.note}>Задайте доли функций. Остаток автоматически отводится под общие зоны; оставьте для них 5–60% здания.</p>
    {zoning.slice(0, -1).map((z, i) => <Field key={z.function} label={`Доля: ${z.function}`}>
      {(p) => <Input {...p} type="number" inputMode="decimal" min={1} max={100} step={1} suffix="%" value={values[i] ?? ''}
        onChange={(e) => onChange(values.map((v, j) => j === i ? e.target.value : v))} />}
    </Field>)}
    <div className={s.commonShare}><span>{zoning.at(-1)?.function}</span><output aria-label="Доля общих зон">{Number.isFinite(common) ? formatPercent(common) : '—'}</output></div>
    {!validZoning(values) && <p role="alert" className={s.error}>Доля каждой функции — от 1%. Для общих зон должно остаться от 5 до 60%.</p>}
    <p className={s.note}>Рост общих зон снижает арендопригодную площадь и выручку. Модель сохраняет коэффициент эффективности функциональных зон и единую ставку аренды.</p>
  </fieldset>;
}
