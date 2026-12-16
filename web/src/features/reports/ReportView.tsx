import { conditions, products } from '../../api/orders';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, Info, Upload } from 'lucide-react';
import type { Report, Scenario, TEPValues } from '../../api/types';
import { AccuracyMeter, Badge, Button, ButtonLink, Icon, Table, Tabs } from '../../design/components';
import { DocSection, DocShell } from '../../design/DocShell';
import { FUNCTION_LABEL } from '../../lib/labels';
import { contextRows } from '../../lib/context';
import {
  formatArea,
  formatDate,
  formatMonthsRange,
  formatNumber,
  formatPercent,
  formatRubRange,
  formatYearsRange,
} from '../../lib/format';
import { ZoningBar } from './ZoningBar';
import { FeasibilityBadge, FeasibilityLabel, PassportSummary, PassportTable, SourceLinks, ZonesList } from './Facts';
import s from './ReportView.module.css';
import { VariantComparison } from '../workshop/VariantComparison';
import { InformationDossier } from '../information/InformationDossier';

type Props = {
  report: Report;
  /** Блок действий в «Как повысить точность»: у демо — регистрация, у своего отчёта — загрузка. */
  improveAction?: ReactNode;
  onDownload?: () => void;
  downloading?: boolean;
  actions?: ReactNode;
  /** Режим печати: без навигации и интерактивных элементов (PDF). */
  print?: boolean;
};

type ReportViewName = 'overview' | 'scenarios' | 'documents' | 'object';
const VIEW_ANCHORS: Record<ReportViewName,string> = { overview:'summary',scenarios:'scenarios',documents:'information',object:'object' };
function viewForHash(hash: string): ReportViewName {
  const key = hash.replace(/^#/, '');
  if (key === 'information') return 'documents';
  if (key.startsWith('scenario') || key === 'compare' || key === 'variants') return 'scenarios';
  if (['object','constraints','method'].includes(key)) return 'object';
  return 'overview';
}

const SCALE = { local: 'Местного значения', city: 'Общегородского значения' };

export function ReportView({ report, improveAction, onDownload, downloading, actions, print }: Props) {
  const r = report.result!;
  const b = report.building;
  const level = report.accuracy_level;
  const best = r.scenarios[0]!;
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    let states: [HTMLDetailsElement, boolean][] = [];
    let printing = false;
    const before = () => { if (printing) return; printing = true; states = Array.from(article.current?.querySelectorAll('details') ?? []).map((node) => [node, node.open]); states.forEach(([node]) => { node.open = true; }); };
    const after = () => { if (!printing) return; states.forEach(([node, open]) => { node.open = open; }); states = []; printing = false; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  const [view, setView] = useState<ReportViewName>(() => viewForHash(window.location.hash));
  useEffect(() => {
    const navigate = () => {
      setView(viewForHash(window.location.hash));
      window.requestAnimationFrame(() => {
        const target = document.getElementById(window.location.hash.slice(1));
        const details = target?.querySelector<HTMLDetailsElement>('details[data-scenario]');
        if (details) details.open = true;
        target?.scrollIntoView({block:'start'});
      });
    };
    window.addEventListener('hashchange', navigate);
    navigate();
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const chooseView = (next: ReportViewName) => {
    setView(next);
    window.history.replaceState(null, '', `#${VIEW_ANCHORS[next]}`);
    window.requestAnimationFrame(() => document.getElementById(VIEW_ANCHORS[next])?.scrollIntoView({block:'start'}));
  };
  const hidden = (name: ReportViewName) => !print && view !== name;

  return (
    <DocShell>
      <article ref={article} className={s.report} data-print={print || undefined}>
        <header className={s.head}>
          <div className={s.kicker}>
            {report.kind === 'demo' ? (
              <Badge tone="neutral">Пример отчёта</Badge>
            ) : report.order ? (
              <Badge tone="neutral">{products[report.order.product]}</Badge>
            ) : report.refined ? (
              <Badge tone="accepted">Уточнён по документам</Badge>
            ) : (
              <Badge tone="draft">Черновик без документов</Badge>
            )}
            <span>Отчёт от {formatDate(report.finished_at ?? report.created_at)}</span>
            {report.mock_data && <Badge tone="neutral">Демонстрационные данные</Badge>}
          </div>
          <h1 className={s.title}>{b.address}</h1>
          <p className={s.sub}>
            {b.name ? `${b.name}, ` : ''}
            {b.year_built} год, {FUNCTION_LABEL[b.original_function].toLowerCase()}, {formatArea(b.area_total_m2)}
          </p>
          <div className={s.headRow}>
            {report.order ? <div>
              <strong>Данные заказчика</strong>
              <p>Техническое состояние — {conditions[report.order.condition].toLowerCase()}</p>
              <p>Арендопригодная площадь — {report.order.rentable_m2.toLocaleString('ru-RU')} м²</p>
            </div> : <div className={s.meter}><AccuracyMeter level={level} compact /></div>}
            {!print && <div className={s.headActions} data-no-print>
            {onDownload && (
              <Button data-no-print icon={ArrowDownToLine} onClick={onDownload} pending={downloading} pendingLabel="Готовим PDF…">
                Скачать PDF
              </Button>
            )}
            {actions}
            </div>}
          </div>
        </header>

        <div className={s.reportTabs}>
        <Tabs label="Разделы отчёта" value={view} onChange={chooseView} items={[
          {value:'overview',label:'Обзор'}, {value:'scenarios',label:'Сценарии',count:r.scenarios.length},
          {value:'documents',label:'Документы'}, {value:'object',label:'Объект'},
        ]}>
        <DocSection id="summary" title="Резюме" hidden={hidden('overview')}>
          <div className={s.recommendation}><span>Рекомендуемый сценарий</span>{best.feasibility && <FeasibilityBadge status={best.feasibility.status} />}<h3>{best.title}</h3></div>
          <dl className={s.keyNums} aria-label={`Ключевые показатели сценария «${best.title}»`}>
            <div>
              <dt>Капвложения</dt>
              <dd>{formatRubRange(best.economics.capex_rub)}</dd>
            </div>
            <div>
              <dt>Окупаемость</dt>
              <dd>{formatYearsRange(best.economics.payback_years)}</dd>
            </div>
            <div>
              <dt>Выручка в год</dt>
              <dd>{formatRubRange(best.economics.revenue_year_rub)}</dd>
            </div>
          </dl>
          <div className={s.overviewLinks}>
            <button onClick={() => chooseView('scenarios')}><span>Варианты использования</span><strong>{r.scenarios.length} сценария</strong><span>Сравнить показатели</span></button>
            <button onClick={() => chooseView('documents')}><span>Состав данных</span><strong>{report.dossier?.length ?? 0} документов</strong><span>Выбрать нужные сведения</span></button>
            <button onClick={() => chooseView('object')}><span>Участок и окружение</span><strong>{b.pzz_zone}</strong><span>Проверить ограничения</span></button>
          </div>
          <details className={s.disclosure} open={print || undefined}><summary>Обоснование рекомендации</summary><p className={s.summary}>{r.summary}</p></details>
          {(r.warnings ?? []).length > 0 && (
            <details className={s.disclosure} open={print || undefined}><summary>Допущения и предупреждения <span>{r.warnings.length}</span></summary><ul className={s.warnings}>
              {(r.warnings ?? []).map((w) => (
                <li key={w}>
                  <Icon as={Info} size={16} />
                  {w}
                </li>
              ))}
            </ul></details>
          )}
        </DocSection>

        {!!r.tech_risks?.length && <DocSection hidden={hidden('overview')} id="technical" title="Риски техсостояния для бюджета">
          <div className={s.technicalSection}>
          <ul className={s.technicalRisks}>{r.tech_risks.map((risk) => <li key={risk.element}>
            <details className={s.riskDetail} open={print || undefined}><summary><span>{risk.element}</span><strong>{formatNumber(risk.reserve.min)}–{formatNumber(risk.reserve.max)}%</strong></summary><p>{risk.note}</p></details>
          </li>)}</ul>
          <p className={s.explanation}>Резервы не включены в капвложения и не складываются автоматически.</p>
          </div>
        </DocSection>}

        <DocSection id="information" title="Данные и документы" hidden={hidden('documents')}>
          <InformationDossier report={report} print={print} />
        </DocSection>

        <DocSection hidden={hidden('object')} id="object" title="Объект и контекст">
          <div className={s.twoCol}>
            <dl className={s.facts}>
              <Fact k="Год постройки" v={String(b.year_built)} />
              <Fact k="Исходное назначение" v={FUNCTION_LABEL[b.original_function]} />
              <Fact k="Площадь здания" v={formatArea(b.area_total_m2)} />
              <Fact k="Этажность" v={String(b.floors)} />
              <Fact k="Площадь участка" v={formatArea(b.area_site_m2)} />
              <Fact k="Зона по ПЗЗ" v={b.pzz_zone} />
              <Fact k="Объект культурного наследия" v={b.is_okn ? 'Да' : 'Нет'} />
            </dl>
            <dl className={s.facts}>
              {contextRows(b.context).map((c) => (
                <Fact key={c.label} k={c.label} v={c.value} />
              ))}
            </dl>
          </div>
          <details className={s.passport} open={print || undefined}>
            <PassportSummary>Паспорт здания: источники и даты</PassportSummary>
            <PassportTable b={b} />
          </details>
          <div className={s.objectSources}>
            <p className={s.assume}>Окружение можно дополнительно сверить по трафику и спросу в Яндекс Геоаналитике. Автоматической сверки нет.</p>
            <SourceLinks print={print} context />
          {!print && (
            <p className={s.more}>
              <Link to={`/map?b=${b.id}`}>Карточка объекта на карте</Link>
            </p>
          )}
          </div>
        </DocSection>

        <DocSection hidden={hidden('object')} id="constraints" title="Зоны и ограничения">
          <ZonesList b={b} />
          <SourceLinks print={print} />
          <p className={s.assume}>Оценка реализуемости — предварительная проверка модели. Демо-разметку и исходные сведения нужно сверить с актуальными данными участка.</p>
        </DocSection>



        <DocSection
          id="scenarios"
          hidden={hidden('scenarios')}
          title="Сценарии"
          lead={print ? undefined : 'Сравните ключевые показатели. Детали открываются у нужного сценария.'}
        >
          {r.scenarios.map((sc, i) => (
            <ScenarioSection key={sc.title} sc={sc} index={i} level={level} print={print} report={report} />
          ))}
        </DocSection>

        <DocSection hidden={hidden('scenarios')} id="compare" title="Сравнение сценариев">
          <Table
            rows={r.scenarios}
            rowKey={(sc) => sc.title}
            columns={[
              { key: 't', header: 'Сценарий', width: '24%', render: (sc) => <span className={s.cmpTitle}>{sc.title}</span> },
              { key: 'f', header: 'Реализуемость', width: '17%', render: (sc) => sc.feasibility ? <FeasibilityBadge status={sc.feasibility.status} /> : 'Не проверена' },
              { key: 'a', header: 'Арендопригодная площадь', numeric: true, render: (sc) => formatArea(sc.tep.after.area_rentable_m2) },
              { key: 'c', header: 'Капвложения', numeric: true, render: (sc) => formatRubRange(sc.economics.capex_rub) },
              { key: 'm', header: 'Срок реализации', numeric: true, render: (sc) => formatMonthsRange(sc.economics.term_months) },
              { key: 'r', header: 'Выручка в год', numeric: true, render: (sc) => formatRubRange(sc.economics.revenue_year_rub) },
              { key: 'p', header: 'Окупаемость', numeric: true, render: (sc) => formatYearsRange(sc.economics.payback_years) },
            ]}
          />
        </DocSection>

        {!!report.variants?.length && <DocSection hidden={hidden('scenarios')} id="variants" title="Варианты собственника">
          <p className={s.assume}>Пользовательские гипотезы по тому же снимку здания. Изменённые допущения не повышают точность и не снимают ограничения.</p>
          <VariantComparison original={best} variants={report.variants} />
        </DocSection>}

        {!!r.next_steps?.length && <DocSection hidden={hidden('overview')} id="next" title="Следующие шаги">
          <details className={s.disclosure} open={print || undefined}><summary>План дальнейших действий <span>{r.next_steps.length}</span></summary><ol className={s.nextSteps}>{r.next_steps.map((step, i) => <li key={step}>
            <span className={s.stepNumber} aria-hidden="true">{String(i + 1).padStart(2, '0')}</span><span>{step}</span>
          </li>)}</ol></details>
        </DocSection>}

        {!report.order && level !== 'high' && (
          <DocSection hidden={hidden('overview')} id="accuracy" title="Как повысить точность">
            <div className={s.improve}>
              {!print && <div data-no-print>{improveAction}</div>}
              <p>Перед заказом укажите техническое состояние и арендопригодную площадь. Заключение об обследовании поможет уточнить объём работ. Сверьте его дату и источник.</p>
            </div>
          </DocSection>
        )}

        <DocSection hidden={hidden('object')} id="method" title="Методика">
          <details className={s.disclosure} open={print || undefined}><summary>Источники и принципы расчёта</summary><p className={s.method}>{r.methodology}</p></details>
          <p className={s.engine}>Версия модели: {report.engine_version}</p>
        </DocSection>
        </Tabs>
        </div>
      </article>
    </DocShell>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className={s.fact}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

const TEP_ROWS: { key: keyof TEPValues; label: string; area?: boolean }[] = [
  { key: 'area_total_m2', label: 'Общая площадь', area: true },
  { key: 'area_rentable_m2', label: 'Арендопригодная площадь', area: true },
  { key: 'floors', label: 'Этажность' },
  { key: 'parking', label: 'Машино-места' },
];

function tepValue(v: number, area?: boolean) {
  if (v === 0) return '—';
  return area ? formatArea(v) : formatNumber(v);
}

function ScenarioSection({ sc, index, level, print, report }: { report: Report; sc: Scenario; index: number; level: Report['accuracy_level']; print?: boolean }) {
  const id = `scenario-${index + 1}`;
  const e = sc.economics;
  const a = sc.assumptions;
  return (
    <section id={id} className={s.scenario} aria-labelledby={`${id}-h`}>
      <details className={s.scenarioDetails} data-scenario open={print || undefined}>
      <summary>
      <div className={s.scHead}>
        <h3 id={`${id}-h`} className={s.scTitle}>
          {sc.title}
        </h3>
        <p className={s.scMeta}>
          {index === 0 ? 'Рекомендуемый сценарий. ' : ''}
          {SCALE[sc.scale]}
        </p>
      </div>
      <dl className={s.scenarioStats}>
        <div><dt>Капвложения</dt><dd>{formatRubRange(e.capex_rub)}</dd></div>
        <div><dt>Окупаемость</dt><dd>{formatYearsRange(e.payback_years)}</dd></div>
        <div><dt>Арендопригодная площадь</dt><dd>{formatArea(sc.tep.after.area_rentable_m2)}</dd></div>
      </dl>
      <span className={s.scenarioHint}>Показатели, зонирование и риски</span>
      {sc.feasibility && <FeasibilityBadge status={sc.feasibility.status} />}
      </summary>
      <div className={s.scenarioBody}>
      <p className={s.scText}>{sc.description}</p>
      {report.order?.product === 'extended' && <Neighbourhood sc={sc} building={report.building} />}

      {sc.feasibility && <div className={s.assessment}>
        <div className={s.assessmentHead}>
          <h4>Проверка реализуемости</h4>
          <FeasibilityBadge status={sc.feasibility.status} />
        </div>
        <ul className={s.checks}>{sc.feasibility.checks.map((check) => <li key={check.text}>
          <FeasibilityLabel status={check.status} /><span>{check.text}</span>
        </li>)}</ul>
      </div>}

      {(sc.pros?.length || sc.cons?.length) ? <div className={s.arguments}>
        <div><h4>Преимущества</h4><ul className={s.positiveList}>{sc.pros?.map((text) => <li key={text}>{text}</li>)}</ul></div>
        <div><h4>Что учесть</h4><ul className={s.cautionList}>{sc.cons?.map((text) => <li key={text}>{text}</li>)}</ul></div>
      </div> : null}

      {sc.evidence && <div className={s.evidence}>
        <div><h4>Данные в расчёте <span>{sc.evidence.confirmed.length}</span></h4><ul>{sc.evidence.confirmed.map((text) => <li key={text}>{text}</li>)}</ul></div>
        <div><h4>Нужно уточнить <span>{sc.evidence.missing.length}</span></h4><ul>{sc.evidence.missing.map((text) => <li key={text}>{text}</li>)}</ul></div>
      </div>}

      <div className={s.tepTable}>
      <h4 className={s.h4}>Технико-экономические показатели</h4>
      <Table
        stack
        rows={TEP_ROWS}
        rowKey={(r) => r.key}
        columns={[
          { key: 'l', header: 'Показатель', render: (r) => r.label },
          { key: 'b', header: 'Сейчас', numeric: true, render: (r) => tepValue(sc.tep.before[r.key], r.area) },
          { key: 'a', header: 'После реновации', numeric: true, render: (r) => tepValue(sc.tep.after[r.key], r.area) },
        ]}
      />
      </div>

      <div className={s.zoning}>
        <h4 className={s.h4}>Функциональное зонирование</h4>
        <ZoningBar zoning={sc.zoning} area={sc.tep.after.area_total_m2} />
      </div>

      <h4 className={s.h4}>Экономика</h4>
      <dl className={s.econ}>
        <div>
          <dt>Капвложения</dt>
          <dd>{formatRubRange(e.capex_rub)}</dd>
        </div>
        <div>
          <dt>Срок реализации</dt>
          <dd>{formatMonthsRange(e.term_months)}</dd>
        </div>
        <div>
          <dt>Выручка в год</dt>
          <dd>{formatRubRange(e.revenue_year_rub)}</dd>
        </div>
        <div>
          <dt>Простая окупаемость</dt>
          <dd>{formatYearsRange(e.payback_years)}</dd>
        </div>
      </dl>
      {a && (
        <p className={s.assume}>
          Допущения: капвложения {formatNumber(a.capex_per_m2_rub / 1000)} тыс. ₽ на м² общей площади, аренда{' '}
          {formatNumber(a.rent_rub_m2_month)} ₽ за м² в месяц, заполняемость {formatPercent(a.occupancy)}, чистый доход{' '}
          {formatPercent(a.noi_share)} выручки.
          {level !== 'high' && ' Диапазон учитывает неопределённость объёма работ.'}
        </p>
      )}

      <h4 className={s.h4}>Риски</h4>
      <ul className={s.risks}>
        {sc.risks.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      </div>
      </details>
    </section>
  );
}

export function ImproveForDemo({ buildingId }: { buildingId: number }) {
  return (
    <div className={s.improveActions}>
      <ButtonLink variant="primary" to={`/pricing?b=${buildingId}`}>Выбрать отчёт по этому зданию</ButtonLink>
    </div>
  );
}

export function ImproveForUser({ buildingId }: { buildingId: number }) {
  return (
    <div className={s.improveActions}>
      <ButtonLink variant="primary" icon={Upload} to={`/objects/${buildingId}/documents`}>
        Загрузить техобследование
      </ButtonLink>
    </div>
  );
}

function Neighbourhood({ sc, building }: { sc: Scenario; building: Report['building'] }) {
  const { context: area, area_site_m2, area_footprint_m2 } = building;
  const delta = sc.tep.after.area_rentable_m2 - sc.tep.before.area_rentable_m2;
  const parking = sc.tep.after.parking;
  const free = Math.max(0, area_site_m2 - area_footprint_m2);
  return <section className={s.assessment}>
    <h4>Влияние на окружение</h4>
    <p>Площадь для аренды {delta === 0 ? 'не изменится' : <>{delta > 0 ? 'вырастет' : 'сократится'} на {Math.abs(delta).toLocaleString('ru-RU')} м²</>}.
      {' '}В радиусе 500 м — {area.social_500m} социальных объектов. {delta > 0 ? 'Проверьте, где новые потоки посетителей пересекутся с маршрутами жителей.' : 'Сверьте часы работы объекта и соседних учреждений.'}</p>
    <p>До метро «{area.metro_name}» — {formatNumber(area.metro_dist_m)} м. {area.metro_dist_m > 1000 ? 'Проверьте нагрузку на подъезды и остановки наземного транспорта.' : 'Проверьте пропускную способность тротуаров между зданием и станцией.'}</p>
    <p>Потребность в парковке — {parking} мест. {free > 0 ? <>За пределами застройки на участке {formatArea(free)}. </> : null}
      {parking * 25 > free ? 'При ориентире 25 м² на место с проездами наземная стоянка не поместится. Изучите варианты вне участка и риск нагрузки на соседние улицы.' : 'До размещения стоянки проверьте проезды, озеленение и пешеходные связи.'}</p>
    {building.is_okn && <p>Для объекта культурного наследия отдельно проверьте, как новые входы, вывески и подъезды повлияют на исторический облик улицы.</p>}
  </section>;
}
