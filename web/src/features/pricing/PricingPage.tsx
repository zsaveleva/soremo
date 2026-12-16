import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueries } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { TopBar } from '../../app/TopBar';
import { api, ApiError } from '../../api/client';
import type { BuildingCard } from '../../api/types';
import { products, conditions, validItem, type Package, type Condition, type Product } from '../../api/orders';
import { Button, ButtonLink, Input, Select, Skeleton } from '../../design/components';
import { formatRub } from '../../lib/format';
import { useSession } from '../auth/session';
import { AddressSearch } from '../map/AddressSearch';
import { usePackages } from './usePackages';
import s from './PricingPage.module.css';

const description = {
  standard: 'Одно здание. Сценарии, показатели до и после, экономика, ограничения и план проверок.',
  extended: 'Стандартный отчёт плюс дополнительные сценарии и влияние на район. Для сложных зданий, включая объекты культурного наследия.',
  portfolio: 'Пять стандартных отчётов и сравнение зданий в одной таблице.',
};

function parseArea(value = '') {
  const clean = value.trim().replace(/[\s\u00a0]/g, '').replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(clean) ? Number(clean) : NaN;
}

type Draft = { condition?: Condition; area?: string };
type Checkout = { payment_id: string; package: Package };

export function PricingPage() {
  const { data: packages, isError, refetch } = usePackages();
  const { user, loading } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [chosen, choose] = useState<Product>((params.get('product') as Product) || 'standard');
  const [ids, setIds] = useState<number[]>(() => {
    const id = Number(params.get('b'));
    return Number.isSafeInteger(id) && id > 0 ? [id] : [];
  });
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [notice, setNotice] = useState('');
  const pkg = packages?.find((p) => p.product === chosen) ?? packages?.[0];
  const limit = pkg?.objects_limit ?? 1;
  const selected = ids.slice(0, limit);
  const cards = useQueries({ queries: selected.map((id) => ({
    queryKey: ['building', id, user?.id], enabled: !!user,
    queryFn: () => api<BuildingCard>(`/buildings/${id}`),
  })) });
  const items = selected.map((id) => ({
    building_id: id, condition: drafts[id]?.condition as Condition,
    rentable_m2: parseArea(drafts[id]?.area),
  }));
  const complete = items.filter((item, i) => validItem(item, cards[i]?.data?.area_total_m2 ?? 0)).length;
  const update = (id: number, patch: Draft) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const checkout = useMutation({
    mutationFn: () => api<Checkout>('/checkout', { method: 'POST', json: { package_id: pkg!.id, items } }),
    onSuccess: (r) => navigate(`/checkout/${r.payment_id}`, { state: { pkg: r.package, addresses: cards.map(c => c.data?.address) } }),
  });
  const next = encodeURIComponent(`/pricing?product=${chosen}${selected[0] ? '&b=' + selected[0] : ''}`);
  const portfolio = pkg?.product === 'portfolio';

  return <>
    <TopBar />
    <main className={s.page}>
      <header className={s.head}>
        <h1 className={s.title}>Отчёты и цены</h1>
        <p className={s.lead}>Карточки зданий бесплатны после регистрации. Отчёты оплачиваются разово.</p>
      </header>
      <div className={s.grid}>
        <div className={s.config}>
          <div className={s.options} role="radiogroup" aria-label="Формат заказа">
            {isError ? <Button onClick={() => refetch()}>Загрузить цены повторно</Button> : !packages ? <Skeleton height={210} /> :
              packages.map(p => <label key={p.id} className={s.option}>
                <input type="radio" name="product" value={p.product} checked={p.id === pkg?.id}
                  onChange={() => { choose(p.product); setNotice(''); checkout.reset(); }} />
                <strong>{products[p.product]}</strong><strong className={s.cost}>{formatRub(p.price_rub)}</strong>
                <span>{description[p.product]}</span>
                {p.product === 'portfolio' && <small>{formatRub(p.price_rub / p.objects_limit)} за здание</small>}
              </label>)}
          </div>
          {user && pkg && <section className={s.options}>
            <h2 className={s.subtitle}>{portfolio ? `Здания в портфеле (${selected.length} из 5)` : 'Данные здания'}</h2>
            {selected.map((id, i) => {
              const card = cards[i]?.data;
              const draft = drafts[id];
              const area = items[i]!.rentable_m2;
              const invalid = !!draft?.area && !(area > 0 && area <= (card?.area_total_m2 ?? 0));
              return <div key={id} className={s.building}>
                <div className={s.address}>
                  <strong>{card?.address ?? (cards[i]?.isError ? 'Здание недоступно. Выберите другое.' : 'Загружаем здание…')}</strong>
                  <Button size="sm" variant="ghost" aria-label={`Убрать здание ${i+1}`} onClick={() => {
                    setIds(ids.filter(x => x !== id)); setNotice('');
                  }}><X size={17} /></Button>
                </div>
                {card && <div className={s.fields}>
                  <label>Техническое состояние
                    <Select value={draft?.condition ?? ''} required onChange={e => update(id, { condition: e.target.value as Condition })}>
                      <option value="">Выберите состояние</option>
                      {Object.entries(conditions).map(([v, label]) => <option value={v} key={v}>{label}</option>)}
                    </Select>
                  </label>
                  <label>Арендопригодная площадь, м²
                    <Input inputMode="decimal" value={draft?.area ?? ''} required placeholder="Например, 1 200" aria-invalid={invalid}
                      onChange={e => update(id, { area: e.target.value })} />
                    <span className={invalid ? s.error : s.note}>{invalid ? 'Укажите больше 0 и не более ' : 'Общая площадь '}{card.area_total_m2.toLocaleString('ru-RU')} м²</span>
                  </label>
                </div>}
              </div>;
            })}
            {selected.length < limit && <AddressSearch key={selected.length} onPick={hit => {
              if (ids.includes(hit.id)) { setNotice('Это здание уже в заказе. Выберите другое.'); return; }
              setNotice(''); setIds([...ids, hit.id]);
            }} />}
            {notice && <p role="alert" className={s.error}>{notice}</p>}
          </section>}
        </div>
        {pkg && <aside className={s.summary}>
          <span className={s.sumLabel}>{products[pkg.product]}</span>
          <strong className={s.price}>{formatRub(pkg.price_rub)}</strong>
          <p>{portfolio ? 'На каждый отчёт — 1–2 дня после получения данных. Сравнение готово вместе с последним отчётом.' : 'Срок подготовки — 1–2 дня после получения данных.'}</p>
          {loading ? <Skeleton height={44} /> : user ? <>
            {complete < limit && <p className={s.note} role="status">{selected.length < limit ? (portfolio ? 'Выберите пять разных зданий.' : 'Найдите здание по адресу.') : (portfolio ? 'Укажите состояние и площадь каждого здания.' : 'Укажите состояние и площадь здания.')} {portfolio && `Заполнено ${complete} из 5.`}</p>}
            {checkout.error && <p role="alert" className={s.error}>{checkout.error instanceof ApiError ? checkout.error.message : 'Не удалось оформить заказ. Попробуйте ещё раз.'}</p>}
            <Button block variant="primary" size="lg" disabled={complete !== limit} pending={checkout.isPending} onClick={() => checkout.mutate()}>Перейти к оплате</Button>
          </> : <>
            <ButtonLink block variant="primary" to={`/signup?next=${next}`}>Зарегистрироваться</ButtonLink>
            <ButtonLink block to={`/login?next=${next}`}>Войти</ButtonLink>
          </>}
          <p className={s.note}>В демо цены ориентировочные, деньги не списываются. Подготовка отчёта ускорена.</p>
          <details className={s.extras}><summary>Дополнительные документы</summary>
            <p>Собственник может загрузить документы бесплатно. ГПЗУ, сведения о сетях и другие материалы можно выбрать в отчёте. Стоимость и актуальность уточняем по запросу.</p>
          </details>
        </aside>}
      </div>
    </main>
  </>;
}
