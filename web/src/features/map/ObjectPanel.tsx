import { useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import type { BuildingCard } from '../../api/types';
import { useBuilding } from '../../api/queries';
import { Badge, Button, ButtonLink, Modal, Skeleton, SkeletonText } from '../../design/components';
import { FUNCTION_LABEL } from '../../lib/labels';
import { formatArea, plural } from '../../lib/format';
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
  if (b.locked) return <div className={s.card}>
    <h3 className={s.h3}>Карточка здания бесплатна</h3>
    <p>Войдите или зарегистрируйтесь, чтобы увидеть характеристики здания, ограничения и доступные документы.</p>
    <ButtonLink to="/pricing">Состав и цены отчётов</ButtonLink>
  </div>;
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
      {!b.locked && <p className={s.subtitle}>
        {b.year_built} год, {FUNCTION_LABEL[b.original_function].toLowerCase()}
      </p>}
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
      <section aria-label="Доступные данные" className={s.accuracy}>
        <h3 className={s.h3}>Документы по зданию</h3>
        <DocsLine b={b} />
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
      <Badge tone="neutral">Принято документов: {b.accuracy.docs_accepted}</Badge>
      {b.accuracy.docs_pending > 0 && <Badge tone="pending">На проверке: {b.accuracy.docs_pending}</Badge>}
      {user && <ButtonLink size="sm" icon={Upload} to={`/objects/${b.id}/documents`}>Загрузить документы</ButtonLink>}
    </div>
  );
}

export function ObjectActions({ b }: { b?: BuildingCard }) {
  const { user } = useSession();
  if (!b) return <Skeleton height={40} />;
  const next = encodeURIComponent(`/map?b=${b.id}`);
  if (!user && !b.is_demo) return <div className={s.actions}>
    <ButtonLink variant="primary" className={s.grow} to={`/signup?next=${next}`}>Зарегистрироваться</ButtonLink>
    <ButtonLink to={`/login?next=${next}`}>Войти</ButtonLink>
  </div>;
  return <div className={s.actions}>
    {b.my_report_id ? <ButtonLink variant="primary" className={s.grow} to={`/reports/${b.my_report_id}`}>Открыть отчёт</ButtonLink>
      : b.is_demo && <ButtonLink variant="primary" className={s.grow} to={`/demo/${b.id}`}>Открыть пример отчёта</ButtonLink>}
    {user && <ButtonLink variant={b.my_report_id || b.is_demo ? 'ghost' : 'primary'} className={s.grow}
      to={`/pricing?b=${b.id}`}>{b.my_report_id ? 'Новый заказ' : 'Заказать отчёт'}</ButtonLink>}
  </div>;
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
