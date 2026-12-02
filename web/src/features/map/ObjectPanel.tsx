import { useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import type { BuildingCard } from '../../api/types';
import { useBuilding } from '../../api/queries';
import { AccuracyMeter, Badge, Button, ButtonLink, Modal, Skeleton, SkeletonText } from '../../design/components';
import { FUNCTION_LABEL } from '../../lib/labels';
import { formatArea, formatDate, formatObjects, plural } from '../../lib/format';
import { contextRows } from '../../lib/context';
import { useSession } from '../auth/session';
import { PassportTable, SourceLinks, ZonesList } from '../reports/Facts';
import s from './ObjectPanel.module.css';

export function ObjectPanelBody({ id }: { id: number }) {
  const { data: b, isError, refetch } = useBuilding(id);
  if (isError)
    return (
      <div className={s.error}>
        <p>Не удалось загрузить объект: нет связи с сервером.</p>
        <Button size="sm" onClick={() => refetch()}>
          Повторить
        </Button>
      </div>
    );
  if (!b) return <PanelSkeleton />;
  return <ObjectCard b={b} />;
}

export function ObjectTitle({ id }: { id: number }) {
  const { data: b } = useBuilding(id);
  if (!b) return <Skeleton width={260} height={26} />;
  return (
    <div className={s.titleBlock}>
      <h2 className={s.address} id="object-title">
        {b.address}
      </h2>
      {b.name && <p className={s.name}>{b.name}</p>}
      <p className={s.subtitle}>
        {b.year_built} год, {FUNCTION_LABEL[b.original_function].toLowerCase()}
      </p>
    </div>
  );
}

function ObjectCard({ b }: { b: BuildingCard }) {
  const [passportOpen, setPassportOpen] = useState(false);
  const context = contextRows(b.context);
  const zones = b.zones?.items.filter((z) => z.effect !== 'info') ?? [];
  const object = [
    ['Площадь здания', formatArea(b.area_total_m2)],
    ['Этажность', String(b.floors)],
    ['Площадь участка', formatArea(b.area_site_m2)],
    ['Площадь застройки', formatArea(b.area_footprint_m2)],
    ['Вид разрешённого использования', b.vri],
    ['Зона по ПЗЗ', b.pzz_zone],
    ['Объект культурного наследия', b.is_okn ? 'Да' : 'Нет'],
    ['Правовой статус, справочно', b.legal_status],
  ];
  return (
    <div className={s.card}>
      {(b.is_demo || b.source === 'user') && (
        <div className={s.tags}>
          {b.is_demo && <Badge tone="neutral">Пример отчёта открыт без регистрации</Badge>}
          {b.source === 'user' && <Badge tone="neutral">Добавлен пользователем</Badge>}
        </div>
      )}

      <dl className={s.keyFacts} aria-label="Главное об объекте">
        {object.slice(0,4).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div className={s.metro}><span>Ближайшее метро</span><strong>{context[0]?.value}</strong></div>
      <div className={s.quickTags}><Badge tone="neutral">ПЗЗ: {b.pzz_zone}</Badge>{b.is_okn && <Badge tone="pending">Объект культурного наследия</Badge>}</div>

      <div className={s.sections}>
      <details className={s.disclosure}>
        <summary>Характеристики здания</summary>
        <dl className={s.facts}>
          {object.slice(4).map(([k, v]) => (
            <div key={k} className={s.fact}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </details>

      <details className={s.disclosure}>
        <summary>Окружение <span>{b.context.social_500m} {plural(b.context.social_500m,'социальный объект','социальных объекта','социальных объектов')} рядом</span></summary>
        <dl className={s.context}>
          {contextRows(b.context).map((r) => (
            <div key={r.label} className={s.ctx}>
              <dt>{r.label}</dt>
              <dd>
                <span className={s.ctxValue}>{r.value}</span>
                <span className={s.ctxCaption}>{r.caption}</span>
              </dd>
            </div>
          ))}
        </dl>
      </details>

      <details className={s.disclosure}>
        <summary>Зоны и ограничения <Badge tone="pending">{b.zones ? `Зон: ${zones.length}, нужна сверка` : 'Не проверены'}</Badge></summary>
        <ZonesList b={b} compact />
        <SourceLinks />
      </details>
      </div>
      <section aria-label="Достоверность данных" className={s.accuracy}>
        <div className={s.accuracyHead}><h3 className={s.h3}>Точность оценки</h3><span>{b.accuracy.level === 'high' ? 'По документам' : 'Предварительная'}</span></div>
        <AccuracyMeter level={b.is_demo ? 'mid' : b.accuracy.level} compact />
        {!b.is_demo && <DocsLine b={b} />}
      </section>
      <Button variant="ghost" size="sm" icon={FileText} onClick={() => setPassportOpen(true)}>Источники и даты</Button>
      <Modal open={passportOpen} title="Паспорт: источники и даты" size="lg" onClose={() => setPassportOpen(false)}><PassportTable b={b} /></Modal>
    </div>
  );
}

function DocsLine({ b }: { b: BuildingCard }) {
  const { user } = useSession();
  return (
    <div className={s.docs}>
      {b.accuracy.docs_accepted > 0 && <Badge tone="accepted">Принято документов: {b.accuracy.docs_accepted}</Badge>}
      {b.accuracy.docs_pending > 0 && <Badge tone="pending">На проверке: {b.accuracy.docs_pending}</Badge>}
      {b.accuracy.level !== 'high' && (
        <ButtonLink
          size="sm"
          icon={Upload}
          to={user ? `/objects/${b.id}/documents` : `/signup?next=${encodeURIComponent(`/objects/${b.id}/documents`)}`}
        >
          Загрузить техобследование
        </ButtonLink>
      )}
    </div>
  );
}

type ActionProps = { b: BuildingCard | undefined; onModel: (b: BuildingCard) => void; modelling?: boolean };

/** Нижняя строка панели: одно главное действие в зависимости от доступа (ТЗ 5.3). */
export function ObjectActions({ b, onModel, modelling }: ActionProps) {
  const { user, access } = useSession();
  if (!b) return <Skeleton height={40} />;

  if (b.is_demo)
    return (
      <ButtonLink variant="primary" block to={`/demo/${b.id}`}>
        Открыть пример отчёта
      </ButtonLink>
    );

  if (b.my_report_id)
    return (
      <div className={s.actions}>
        <ButtonLink variant="primary" to={`/reports/${b.my_report_id}`} className={s.grow}>
          Открыть отчёт
        </ButtonLink>
        <Button onClick={() => onModel(b)} pending={modelling} pendingLabel="Запускаем…">
          Пересчитать
        </Button>
      </div>
    );

  if (!user)
    return (
      <div className={s.gate}>
        <p className={s.gateText}>Для отчёта нужен доступ. Карточки и три примера отчётов открыты без регистрации.</p>
        <div className={s.actions}>
          <ButtonLink variant="primary" to={`/signup?next=${encodeURIComponent(`/map?b=${b.id}`)}`} className={s.grow}>
            Зарегистрироваться
          </ButtonLink>
          <ButtonLink to="/pricing">Пакеты и цены</ButtonLink>
        </div>
      </div>
    );

  if (!access || access.status !== 'active')
    return (
      <div className={s.gate}>
        <p className={s.gateText}>Для отчёта нужен доступ: выберите пакет на нужное число объектов.</p>
        <ButtonLink variant="primary" block to="/pricing">
          Выбрать пакет
        </ButtonLink>
      </div>
    );

  const left = access.objects_limit === null ? null : access.objects_limit - access.objects_used;
  if (left !== null && left <= 0)
    return (
      <div className={s.gate}>
        <p className={s.gateText}>
          Лимит пакета исчерпан: {formatObjects(access.objects_limit)} из {formatObjects(access.objects_limit)}. Продлите доступ или
          выберите пакет больше.
        </p>
        <ButtonLink variant="primary" block to="/pricing">
          Выбрать пакет
        </ButtonLink>
      </div>
    );

  return (
    <div className={s.gate}>
      <Button variant="primary" block onClick={() => onModel(b)} pending={modelling} pendingLabel="Запускаем…">
        Смоделировать сценарии
      </Button>
      <p className={s.quota}>
        {left === null
          ? `Пакет «Все объекты» до ${formatDate(access.ends_at)}.`
          : `Спишется 1 объект, останется ${formatObjects(left - 1)}. Пересчёт этого объекта потом бесплатный.`}
      </p>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className={s.card} aria-busy="true" aria-label="Загружаем карточку">
      <div className={s.skelBlock}>
        <Skeleton width={80} height={14} />
        <SkeletonText lines={5} />
      </div>
      <div className={s.skelBlock}>
        <Skeleton width={90} height={14} />
        <SkeletonText lines={4} />
      </div>
    </div>
  );
}
