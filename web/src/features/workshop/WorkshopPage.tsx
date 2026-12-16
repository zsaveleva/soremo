import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, RotateCcw, Save, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import type { Report, Scenario, ScenarioAssumptions, ScenarioFunction, ScenarioVariant } from '../../api/types';
import { TopBar } from '../../app/TopBar';
import { Badge, Button, ButtonLink, Field, Input, Select, useToast } from '../../design/components';
import { DocShell } from '../../design/DocShell';
import { formatArea, formatRubRange, formatYearsRange } from '../../lib/format';
import { useSession } from '../auth/session';
import { FeasibilityBadge, FeasibilityLabel } from '../reports/Facts';
import { ReportSkeleton } from '../reports/DemoReportPage';
import { IS_STATIC } from '../../api/static';
import { VariantComparison } from './VariantComparison';
import { AreaBalance } from './AreaBalance';
import { validZoning, zoningRequest, zoningValues, ZoningEditor } from './ZoningEditor';
import s from './Workshop.module.css';

type Fields = { capex: string; rent: string; occupancy: string; noi: string };
const FIELDS = [
  { key: 'capex', label: 'Ремонт и реконструкция', suffix: '₽/м²', min: 1000, max: 10000000, step: 1000 },
  { key: 'rent', label: 'Ставка аренды в месяц', suffix: '₽/м²', min: 1, max: 1000000, step: 10 },
  { key: 'occupancy', label: 'Заполняемость', suffix: '%', min: 1, max: 100, step: 1 },
  { key: 'noi', label: 'Чистый доход от выручки', suffix: '%', min: 1, max: 100, step: 1 },
] as const;
function toFields(a: ScenarioAssumptions): Fields {
  return { capex: String(a.capex_per_m2_rub), rent: String(a.rent_rub_m2_month), occupancy: String(Math.round(a.occupancy * 10000) / 100), noi: String(Math.round(a.noi_share * 10000) / 100) };
}
function useDebounced(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = window.setTimeout(() => setSettled(value), 300); return () => window.clearTimeout(t); }, [value]);
  return settled;
}

export function WorkshopPage() {
  const { id } = useParams();
  const { user, loading } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [functionCode, setFunctionCode] = useState('');
  const [draft, setDraft] = useState<Fields | null>(null);
  const [zoneDraft, setZoneDraft] = useState<string[] | null>(null);
  const [name, setName] = useState('Мой вариант');
  const [selected, setSelected] = useState<string[]>([]);
  const reportQuery = useQuery({ queryKey: ['report', id], queryFn: ({ signal }) => api<Report>(`/reports/${id}`, { signal }), enabled: !loading && !!user });
  const report = reportQuery.data;
  const canEdit = report?.status === 'ready' && report.can_share === true && !report.order;
  const functions = useQuery({ queryKey: ['scenario-functions'], queryFn: () => api<ScenarioFunction[]>('/scenario-functions'), staleTime: Infinity, enabled: canEdit });
  const code = functionCode || report?.result?.scenarios[0]?.function_code || '';
  const errors = useMemo(() => {
    const e: Partial<Record<keyof Fields, string>> = {};
    if (draft) for (const f of FIELDS) {
      const n = Number(draft[f.key]);
      if (!draft[f.key].trim() || !Number.isFinite(n) || n < f.min || n > f.max) e[f.key] = `Укажите значение от ${f.min.toLocaleString('ru-RU')} до ${f.max.toLocaleString('ru-RU')}`;
    }
    return e;
  }, [draft]);
  const assumptions: ScenarioAssumptions | undefined = draft ? { capex_per_m2_rub: Number(draft.capex), rent_rub_m2_month: Number(draft.rent), occupancy: Number(draft.occupancy) / 100, noi_share: Number(draft.noi) / 100 } : undefined;
  const zonesValid = zoneDraft === null || validZoning(zoneDraft);
  const request = JSON.stringify({ function_code: code, assumptions, zoning_shares: zoneDraft === null ? undefined : zoningRequest(zoneDraft) });
  const settled = useDebounced(request);
  const preview = useQuery({
    queryKey: ['variant-preview', id, settled],
    queryFn: ({ signal }) => api<Scenario>(`/reports/${id}/variants/preview`, { method: 'POST', json: JSON.parse(settled), signal }),
    enabled: canEdit && !!code && Object.keys(errors).length === 0 && zonesValid && request === settled,
    placeholderData: (previous) => previous,
    retry: false, staleTime: 30_000,
  });
  const current = preview.data?.function_code === code ? preview.data : undefined;
  const busy = request !== settled || preview.isFetching;
  const values = draft ?? (current?.assumptions ? toFields(current.assumptions) : { capex: '', rent: '', occupancy: '', noi: '' });
  const nameValid = name.trim().length > 0 && Array.from(name.trim()).length <= 80 && !/[\u0000-\u001f\u007f]/.test(name);
  const canSave = !!current && !busy && !preview.error && zonesValid && Object.keys(errors).length === 0 && nameValid;
  function resetParameters() { setDraft(null); setZoneDraft(null); }
  function copyVariant(v: ScenarioVariant) {
    setFunctionCode(v.scenario.function_code);
    setDraft(v.scenario.assumptions ? toFields(v.scenario.assumptions) : null);
    setZoneDraft(zoningValues(v.scenario.zoning));
    setName(`${v.name.slice(0, 70)} — копия`);
    document.getElementById('parameters-title')?.focus();
    document.getElementById('parameters-title')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    toast({ message: 'Параметры загружены. Сохранение создаст отдельный вариант.' });
  }
  const save = useMutation({
    mutationFn: () => api<ScenarioVariant>(`/reports/${id}/variants`, { method: 'POST', json: { name: name.trim(), function_code: code, assumptions: current?.assumptions, zoning_shares: zoneDraft === null ? undefined : zoningRequest(zoneDraft) } }),
    onSuccess: (v) => {
      qc.setQueryData<Report>(['report', id], (old) => old ? { ...old, variants: [...(old.variants ?? []), v] } : old);
      setSelected((old) => [...old.slice(-2), v.id]);
      toast({ message: 'Вариант сохранён в отчёте', tone: 'done' });
    },
  });
  const remove = useMutation({
    mutationFn: (variantId: string) => api<void>(`/reports/${id}/variants/${variantId}`, { method: 'DELETE' }),
    onSuccess: (_, variantId) => {
      qc.setQueryData<Report>(['report', id], (old) => old ? { ...old, variants: old.variants?.filter((v) => v.id !== variantId) } : old);
      setSelected((old) => old.filter((x) => x !== variantId));
      toast({ message: 'Вариант удалён из отчёта', tone: 'done' });
    },
  });

  if (!loading && !user) return <><TopBar /><DocShell><h1 className={s.title}>Войдите, чтобы проверить свою идею</h1><ButtonLink to={`/login?next=${encodeURIComponent(`/reports/${id}/workshop`)}`}>Войти</ButtonLink></DocShell></>;
  if (reportQuery.error || (report && !canEdit)) return <><TopBar /><DocShell><h1 className={s.title}>Редактор недоступен</h1><p>{reportQuery.error?.message ?? 'Откройте готовый отчёт, который принадлежит вам.'}</p><ButtonLink to={`/reports/${id}`}>К отчёту</ButtonLink></DocShell></>;
  if (!report?.result) return <><TopBar /><ReportSkeleton /></>;
  const variants = report.variants ?? [];
  const chosen = variants.filter((v) => selected.includes(v.id));
  const comparison = chosen.length ? chosen : current ? [{ id: 'preview', name: 'Текущий вариант', scenario: current, engine_version: 'preview', created_at: '' }] : [];

  return <>
    <TopBar />
    <main className={s.page}>
      <header className={s.pageHead}>
        <ButtonLink variant="ghost" size="sm" to={`/reports/${id}${variants.length ? '#variants' : ''}`}>К отчёту</ButtonLink>
        <h1 className={s.title}>Проверить свою идею</h1>
        <p className={s.address}>{report.building.address}</p>
        <p className={s.lead}>Распределите площадь между функциями и проверьте экономику своей идеи. Сохраняйте варианты и сравнивайте их с исходным сценарием. Повторно лимит объектов не списывается.</p>
      </header>
      <div className={s.workspace}>
        <section className={s.controls} aria-labelledby="parameters-title">
          <h2 id="parameters-title" tabIndex={-1}>Параметры варианта</h2>
          <Field label="Новая функция здания" error={functions.error?.message}>
            {(p) => <Select {...p} value={code} disabled={!functions.data} onChange={(e) => { setFunctionCode(e.target.value); resetParameters(); }}>
              {(functions.data ?? []).map((f) => <option key={f.code} value={f.code}>{f.title}</option>)}
            </Select>}
          </Field>
          {current && <ZoningEditor zoning={current.zoning} values={zoneDraft ?? zoningValues(current.zoning)} onChange={setZoneDraft} disabled={save.isPending} />}
          <h3 className={s.controlHeading}>Экономические допущения</h3>
          {FIELDS.map((f) => <Field key={f.key} label={f.label} error={errors[f.key]}>
            {(p) => <Input {...p} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} suffix={f.suffix}
              value={values[f.key]} disabled={!current && !draft} onChange={(e) => setDraft({ ...values, [f.key]: e.target.value })} />}
          </Field>)}
          <Button variant="ghost" size="sm" icon={RotateCcw} disabled={!draft && !zoneDraft} onClick={resetParameters}>Вернуть параметры модели</Button>
          <div className={s.saveBlock}>
            <Field label="Название варианта" error={!nameValid ? 'Название — от 1 до 80 символов' : undefined}>
              {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Button variant="primary" icon={Save} block disabled={!canSave || variants.length >= 20} pending={save.isPending} pendingLabel="Сохраняем…" onClick={() => save.mutate()}>Сохранить вариант</Button>
            <p className={s.note}>{IS_STATIC ? 'В демо варианты сохраняются только в этом браузере.' : 'Сохранённые варианты попадут в отчёт, PDF и будут доступны по его публичной ссылке.'}</p>
            {(save.error || remove.error) && <p role="alert" className={s.error}>{(save.error || remove.error)?.message}</p>}
          </div>
        </section>
        <section className={s.preview} aria-labelledby="preview-title" aria-busy={busy}>
          <div className={s.sectionHead}><h2 id="preview-title">Результат проверки</h2><Badge tone="draft">Пользовательская гипотеза</Badge></div>
          <p className={s.note} role="status">{!zonesValid || Object.keys(errors).length ? 'Исправьте параметры. Ниже показан последний успешный расчёт.' : busy ? 'Пересчитываем показатели…' : 'Предварительная оценка по демо-модели. Точность исходного отчёта не меняется.'}</p>
          {preview.error && <p role="alert" className={s.error}>{preview.error.message}</p>}
          {current ? <>
            <h3 className={s.functionTitle}>{current.title}</h3>
            <p>{current.description}</p>
            <AreaBalance scenario={current} />
            <dl className={s.metrics} aria-label="Экономика текущего варианта">
              <div><dt>Капвложения</dt><dd>{formatRubRange(current.economics.capex_rub)}</dd></div>
              <div><dt>Выручка в год</dt><dd>{formatRubRange(current.economics.revenue_year_rub)}</dd></div>
              <div><dt>Простая окупаемость</dt><dd>{formatYearsRange(current.economics.payback_years)}</dd></div>
            </dl>
            <p className={s.note}>Общая площадь {formatArea(current.tep.after.area_total_m2)}, арендопригодная {formatArea(current.tep.after.area_rentable_m2)}. Выручка = арендопригодная площадь × ставка × 12 × заполняемость; окупаемость = капвложения / чистый годовой доход.</p>
            {current.feasibility && <div className={s.feasibility}>
              <div className={s.sectionHead}><h3>Реализуемость функции</h3><FeasibilityBadge status={current.feasibility.status} /></div>
              <ul className={s.checks}>{current.feasibility.checks.map((c) => <li key={c.text}><FeasibilityLabel status={c.status} /><span>{c.text}</span></li>)}</ul>
            </div>}
            <p className={s.caution}>Изменение ставок не снимает правовые и технические ограничения. Нужны проверка спроса, документов и состояния здания.</p>
          </> : !preview.error && <p className={s.loading}>Выберите функцию и дождитесь расчёта.</p>}
        </section>
      </div>
      <section className={s.saved} aria-labelledby="saved-title">
        <div className={s.sectionHead}><h2 id="saved-title">Сохранённые варианты</h2><span className={s.note}>{variants.length} из 20</span></div>
        <p className={s.note}>Выберите до трёх вариантов для сравнения с исходным сценарием.</p>
        {variants.length === 0 ? <p className={s.empty}>Сохраните первый вариант — он останется здесь после обновления страницы.</p> : <ul className={s.savedList}>{variants.map((v) => <li key={v.id}>
          <label><input type="checkbox" checked={selected.includes(v.id)} disabled={!selected.includes(v.id) && selected.length >= 3} onChange={(e) => setSelected((old) => e.target.checked ? [...old, v.id] : old.filter((x) => x !== v.id))} /><span><strong>{v.name}</strong><span>{v.scenario.title}</span></span></label>
          <div className={s.variantActions}>
            <Button variant="ghost" size="sm" icon={Copy} aria-label={`Изменить копию «${v.name}»`} disabled={save.isPending} onClick={() => copyVariant(v)}>Изменить копию</Button>
            <Button variant="ghost" size="sm" icon={Trash2} iconOnly aria-label={`Удалить вариант «${v.name}»`} disabled={remove.isPending} onClick={() => remove.mutate(v.id)} />
          </div>
        </li>)}</ul>}
      </section>
      <section className={s.comparison} aria-labelledby="comparison-title"><h2 id="comparison-title">Сравнение вариантов</h2><VariantComparison original={report.result.scenarios[0]!} variants={comparison} exportable /></section>
    </main>
  </>;
}
