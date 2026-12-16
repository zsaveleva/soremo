import { useQueries } from '@tanstack/react-query';
import { Link, Navigate, useParams } from 'react-router-dom';
import { TopBar } from '../../app/TopBar';
import { api } from '../../api/client';
import { useMyReports } from '../../api/queries';
import type { Report } from '../../api/types';
import { Button, ButtonLink, SkeletonText, Table } from '../../design/components';
import { formatArea, formatRubRange, formatYearsRange } from '../../lib/format';
import { useSession } from '../auth/session';
import s from './AccountPage.module.css';

export function PortfolioPage() {
  const { id } = useParams();
  const { user, loading } = useSession();
  const reports = useMyReports(!!user);
  const group = reports.data?.filter(r => r.order_id === id && r.product === 'portfolio') ?? [];
  const details = useQueries({ queries: group.map(r => ({
    queryKey: ['report', r.id], enabled: !!user,
    queryFn: () => api<Report>(`/reports/${r.id}`),
    refetchInterval: (q: { state: { data?: Report } }) =>
      q.state.data && ['running', 'queued'].includes(q.state.data.status) ? 1500 : false as const,
  })) });
  const rows = group.map((r, i) => ({ ...r, query: details[i]!, best: details[i]?.data?.result?.scenarios[0] }));
  const ready = rows.filter(r => r.best).length;
  if (!loading && !user) return <Navigate to={`/login?next=/portfolio/${id}`} replace />;
  return <>
    <TopBar />
    <main className={s.page}>
      <ButtonLink to="/account?tab=portfolios" variant="ghost">Мои портфели</ButtonLink>
      <h1 className={s.title}>Сравнение зданий</h1>
      {reports.isError ? <Button onClick={() => reports.refetch()}>Повторить загрузку</Button> :
        !reports.data ? <SkeletonText lines={5} /> : !group.length ? <p>Портфель не найден.</p> : <>
          <p role="status" className={s.hint}>{ready === 5 ? 'Все пять отчётов готовы.' : `Готово отчётов — ${ready} из 5.`} Для каждого здания показан рекомендуемый сценарий. Нажмите на адрес, чтобы изучить остальные варианты.</p>
          <Table rows={rows} rowKey={r => r.id} columns={[
            { key: 'address', header: 'Здание', render: r => <Link className={s.rowLink} to={`/reports/${r.id}`}>{r.address}</Link> },
            { key: 'scenario', header: 'Сценарий', render: r => r.query.isError ? <Button size="sm" onClick={() => r.query.refetch()}>Повторить</Button> :
              r.best?.title ?? (r.query.data?.status === 'failed' ? 'Ошибка подготовки. Откройте отчёт для повтора.' : 'Готовится…') },
            { key: 'area', header: 'Площадь для аренды после работ', numeric: true, render: r => r.best ? formatArea(r.best.tep.after.area_rentable_m2) : '—' },
            { key: 'capex', header: 'Капвложения', numeric: true, render: r => r.best ? formatRubRange(r.best.economics.capex_rub) : '—' },
            { key: 'payback', header: 'Окупаемость', numeric: true, render: r => r.best ? formatYearsRange(r.best.economics.payback_years) : '—' },
          ]} />
        </>}
    </main>
  </>;
}
