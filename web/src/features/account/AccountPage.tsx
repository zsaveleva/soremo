import { products } from '../../api/orders';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LogOut, Map as MapIcon, Plus, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useMyDocuments, useMyObjectRequests, useMyReports } from '../../api/queries';
import type { MyReport } from '../../api/types';
import { TopBar } from '../../app/TopBar';
import { Badge, Button, ButtonLink, SkeletonText, Table, Tabs } from '../../design/components';
import { Footprint } from '../../design/Logo';
import { formatBytes, formatDateShort } from '../../lib/format';
import { DOC_KIND_LABEL, REVIEW_LABEL, REVIEW_TONE } from '../../lib/labels';
import { useSession } from '../auth/session';
import s from './AccountPage.module.css';

type Tab = 'portfolios' | 'objects' | 'docs';

export function AccountPage() {
  const { user, notifications, loading, signOut, reload } = useSession();
  const [params, setParams] = useSearchParams();
  const [leaving, setLeaving] = useState(false);
  const tab: Tab = params.get('tab') === 'portfolios' ? 'portfolios' : params.get('tab') === 'docs' ? 'docs' : 'objects';
  const welcome = (useLocation().state as { welcome?: boolean } | null)?.welcome;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reports = useMyReports(!!user);
  const docs = useMyDocuments(!!user);
  const requests = useMyObjectRequests(!!user);

  const unread = notifications.filter((n) => !n.read);
  useEffect(() => {
    if (!unread.length) return;
    const t = window.setTimeout(() => api('/me/notifications/read', { method: 'POST' }).then(reload).catch(() => {}), 4000);
    return () => window.clearTimeout(t);
  }, [unread.length, reload]);

  if (loading) return null;
  if (!user) return <Navigate to={leaving ? '/' : '/login?next=/account'} replace />;

  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });

  return (
    <>
      <TopBar />
      <main className={s.page}>
        <header className={s.head}>
          <div>
            <h1 className={s.title}>Кабинет</h1>
            <p className={s.who}>
              {user.company_name ? `${user.company_name}, ` : ''}
              {user.email}
            </p>
          </div>
          <Button
            variant="ghost"
            icon={LogOut}
            onClick={() => {
              // Пока грузится экран карты, кабинет ещё на экране; флаг не даёт ему перекинуть на вход.
              setLeaving(true);
              void signOut();
            }}
          >
            Выйти
          </Button>
        </header>

        {welcome && <p className={s.welcome}>Email подтверждён. Карточки зданий доступны бесплатно.</p>}

        {notifications.length > 0 && (
          <section className={s.notes} aria-label="Уведомления">
            <ul>
              {notifications.slice(0, 4).map((n) => (
                <li key={n.id} data-unread={!n.read || undefined}>
                  <span className={s.noteDate}>{formatDateShort(n.created_at)}</span>
                  <span>
                    {n.text}
                    {n.link && (
                      <>
                        {' '}
                        <a href={n.link}>Открыть</a>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className={s.hint}><ButtonLink to="/pricing" variant="primary">Заказать отчёт</ButtonLink></div>

        <Tabs
          label="Разделы кабинета"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'objects', label: 'Отчёты', count: reports.data?.length },
            { value: 'portfolios', label: 'Портфели' },
            { value: 'docs', label: 'Документы', count: docs.data?.length },
          ]}
        >
          {tab === 'portfolios' && <Portfolios reports={reports.data} />}
          {tab === 'objects' && (
            <ObjectsTab
              reports={reports.data}
              requests={requests.data}
              onOpen={(r) => {
                qc.removeQueries({ queryKey: ['report', r.id] });
                navigate(`/reports/${r.id}`);
              }}
            />
          )}
          {tab === 'docs' && <DocsTab />}
        </Tabs>
      </main>
    </>
  );
}

function Portfolios({ reports }: { reports?: MyReport[] }) {
  if (!reports) return <SkeletonText lines={3} />;
  const groups = new Map<string, MyReport[]>();
  for (const r of reports) {
    if (r.product !== 'portfolio' || !r.order_id) continue;
    const group = groups.get(r.order_id) ?? [];
    group.push(r);
    groups.set(r.order_id, group);
  }
  if (!groups.size) return <Empty text="В портфеле можно сравнить пять зданий." action={<ButtonLink to="/pricing?product=portfolio">Собрать портфель</ButtonLink>} />;
  return <div className={s.stack}>{Array.from(groups, ([id, group]) => <section key={id}>
    <h2>Портфель от {formatDateShort(group[0]!.created_at)}</h2>
    <p className={s.hint}>{group.map(r => r.address).join(' • ')}</p>
    <ButtonLink to={`/portfolio/${id}`}>Сравнить здания</ButtonLink>
  </section>)}</div>;
}

function ObjectsTab({
  reports,
  requests,
  onOpen,
}: {
  reports: MyReport[] | undefined;
  requests: import('../../api/types').ObjectRequest[] | undefined;
  onOpen: (r: MyReport) => void;
}) {
  if (!reports) return <SkeletonText lines={5} />;
  return (
    <div className={s.stack}>
      {reports.length === 0 ? (
        <Empty
          text="Пока нет отчётов. Выберите объект на карте и нажмите «Заказать отчёт»."
          action={
            <ButtonLink to="/" variant="primary" icon={MapIcon}>
              К карте
            </ButtonLink>
          }
        />
      ) : (
        <Table
          rows={reports}
          rowKey={(r) => r.id}
          onRowClick={onOpen}
          columns={[
            {
              key: 'a',
              header: 'Объект',
              render: (r) => (
                <a href={`/reports/${r.id}`} onClick={(e) => e.preventDefault()} className={s.rowLink}>
                  <span className={s.addr}>{r.address}</span>
                  {r.name && <span className={s.sub}>{r.name}</span>}
                </a>
              ),
            },
            { key: 'd', header: 'Отчёт', render: (r) => formatDateShort(r.finished_at ?? r.created_at) },
            { key: 'p', header: 'Формат', render: (r) => r.product ? products[r.product] : 'Архив' },
            { key: 's', header: 'Статус', render: (r) => r.status === 'ready'
              ? <Badge tone="accepted">Готов</Badge> : <Badge tone="pending">{r.status === 'failed' ? 'Ошибка' : 'Готовится'}</Badge> },
          ]}
        />
      )}
      {requests && requests.length > 0 && (
        <section>
          <h2 className={s.h2}>Заявки на добавление объектов</h2>
          <Table
            rows={requests}
            rowKey={(r) => r.id}
            columns={[
              { key: 'a', header: 'Адрес', render: (r) => r.address },
              { key: 'd', header: 'Подана', render: (r) => formatDateShort(r.created_at) },
              {
                key: 's',
                header: 'Статус',
                render: (r) => (
                  <span className={s.statusCell}>
                    <Badge tone={REVIEW_TONE[r.status]}>{REVIEW_LABEL[r.status]}</Badge>
                    {r.status === 'accepted' && <a href={`/map?b=${r.building_id}`}>На карте</a>}
                    {r.review_comment && <span className={s.sub}>{r.review_comment}</span>}
                  </span>
                ),
              },
            ]}
          />
        </section>
      )}
      <p>
        <ButtonLink to="/objects/new" icon={Plus} variant="ghost">
          Добавить объект, которого нет в базе
        </ButtonLink>
      </p>
    </div>
  );
}

function DocsTab() {
  const { data } = useMyDocuments();
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!data) return <SkeletonText lines={4} />;
  if (data.length === 0)
    return (
      <Empty
        text="Документов пока нет. Загрузите их бесплатно из карточки здания или из отчёта."
        action={
          <ButtonLink to="/" icon={Upload}>
            Выбрать объект на карте
          </ButtonLink>
        }
      />
    );
  return (
    <Table
      rows={data}
      rowKey={(d) => d.id}
      columns={[
        {
          key: 'f',
          header: 'Файл',
          render: (d) => (
            <span className={s.fileCell}>
              <span className={s.addr}>{d.file_name}</span>
              <span className={s.sub}>
                {DOC_KIND_LABEL[d.kind]} от {formatDateShort(d.issued_on)}, {formatBytes(d.size)}
              </span>
            </span>
          ),
        },
        { key: 'o', header: 'Объект', render: (d) => <a href={`/map?b=${d.building_id}`}>{d.address}</a> },
        {
          key: 's',
          header: 'Статус',
          render: (d) => (
            <span className={s.statusCell}>
              <Badge tone={REVIEW_TONE[d.status]}>{REVIEW_LABEL[d.status]}</Badge>
              {d.status === 'pending' && <span className={s.sub}>До 2 рабочих дней</span>}
              {d.review_comment && (
                <button type="button" className={s.linkBtn} onClick={() => setExpanded(expanded === d.id ? null : d.id)}>
                  {expanded === d.id ? d.review_comment : 'Причина'}
                </button>
              )}
            </span>
          ),
        },
      ]}
    />
  );
}

function Empty({ text, action }: { text: string; action: React.ReactNode }) {
  return (
    <div className={s.empty}>
      <Footprint size={40} muted />
      <p>{text}</p>
      {action}
    </div>
  );
}
