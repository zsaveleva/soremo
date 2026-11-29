import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, MapPinned, Plug, Plus, X } from 'lucide-react';
import type { InformationRequest, Report, UtilityResource } from '../../api/types';
import { api } from '../../api/client';
import { IS_STATIC } from '../../api/static';
import { Badge, Button, ButtonLink, Icon, Modal } from '../../design/components';
import { formatDateShort, plural } from '../../lib/format';
import { freshness, INFORMATION, matchingDocument, RESOURCES } from './catalogue';
import { DocumentFile } from './DocumentFile';
import s from './InformationDossier.module.css';

const GROUPS = [
  { id: 'land', title: 'Участок', icon: MapPinned },
  { id: 'networks', title: 'Сети', icon: Plug },
  { id: 'technical', title: 'Здание', icon: Building2 },
] as const;
const RESOURCE_NAMES: Record<UtilityResource, string> = { electricity: 'Электричество', gas: 'Газ', water: 'Вода', heat: 'Тепло' };

export function InformationDossier({ report, print }: { report: Report; print?: boolean }) {
  const owner = report.kind === 'user' && report.can_share === true;
  const docs = report.dossier ?? [];
  const asOf = report.information_as_of ?? (report.finished_at ?? report.created_at).slice(0, 10);
  const [selected, setSelected] = useState<string[]>(report.information_request?.items ?? []);
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [topic, setTopic] = useState<(typeof GROUPS)[number]['id']>('land');
  const [resource, setResource] = useState<UtilityResource>('electricity');
  const qc = useQueryClient();
  const request = useMutation({
    mutationFn: () => api<InformationRequest>(`/reports/${report.id}/information-request`, { method: 'POST', json: { items: selected } }),
    onSuccess: (value) => qc.setQueryData<Report>(['report', report.id], (old) => old ? { ...old, information_request: value } : old),
  });
  const cancel = useMutation({
    mutationFn: () => api<void>(`/reports/${report.id}/information-request`, { method: 'DELETE' }),
    onSuccess: () => {
      setSelected([]); request.reset();
      qc.setQueryData<Report>(['report', report.id], (old) => old ? { ...old, information_request: undefined } : old);
    },
  });
  const received = INFORMATION.filter((i) => matchingDocument(i, docs));
  const old = received.filter((i) => freshness(matchingDocument(i, docs), i, asOf).outdated).length;
  const visible = INFORMATION.filter((i) => matchingDocument(i, docs) || (owner && !print && selected.includes(i.id)));
  const candidates = INFORMATION.filter((i) => i.group === topic && (topic !== 'networks' || i.resource === resource));
  const saved = report.information_request;
  const unchanged = saved && [...selected].sort().join(',') === [...saved.items].sort().join(',');
  const openCatalogue = () => { setDraft(selected); setCatalogueOpen(true); };
  const uploadURL = (kind?: string, network?: string) => `/objects/${report.building.id}/documents?report=${encodeURIComponent(report.id)}${kind ? `&kind=${kind}` : ''}${network ? `&resource=${network}` : ''}`;
  return <div className={s.dossier}>
    <div className={s.toolbar}>
      <div className={s.inventory} aria-label="Состав выбранных сведений"><strong>{received.length} {plural(received.length, 'документ получен', 'документа получено', 'документов получено')}</strong>{old > 0 && <Badge tone="pending">Обновить: {old}</Badge>}<span>На {formatDateShort(asOf)}</span></div>
      {!print && <div className={s.actions}>
        <Button size="sm" icon={Plus} onClick={openCatalogue}>Добавить сведения</Button>
        {owner && !IS_STATIC && <ButtonLink size="sm" variant="ghost" to={uploadURL()}>Загрузить документы</ButtonLink>}
      </div>}
    </div>
    <div className={s.base}><Badge tone="neutral">Базовый пакет</Badge><span>Паспорт, сценарии и экономика</span><a href="#object">Исходные данные</a></div>

    {visible.length === 0 ? <div className={s.empty}>
      <Icon as={Building2} size={28} /><div><h3>{print ? 'Документы не использованы' : 'Сведения под вашу задачу'}</h3><p>{print ? 'Оценка выполнена на данных базового пакета.' : 'Добавьте только то, что нужно: участок, отдельную сеть или документы здания.'}</p></div>
    </div> : <div className={s.groups}>{GROUPS.map((group) => {
      const entries = visible.filter((i) => i.group === group.id);
      if (!entries.length) return null;
      return <section key={group.id} className={s.group} aria-label={group.title}>
        <h3><Icon as={group.icon} size={18} />{group.title}</h3>
        {entries.map((item) => {
          const doc = matchingDocument(item, docs);
          const state = freshness(doc, item, asOf);
          return <article key={item.id} className={s.item}>
            <details open={print || undefined}>
              <summary><span className={s.itemName}>{item.title}</span><span className={s.rowMeta}>{doc && <span>{formatDateShort(doc.issued_on)}</span>}<Badge tone={state.tone}>{doc ? state.label : 'Нужно получить'}</Badge></span></summary>
              <div className={s.itemBody}>
                <p className={s.note}>{item.description}</p>
                {doc && <dl className={s.metadata}>
                  <div><dt>Источник</dt><dd>{doc.own ? doc.details.issuer || 'Собственник / представитель' : 'Реквизиты закрыты'}</dd></div>
                  <div><dt>Действует до</dt><dd>{doc.details.valid_until ? formatDateShort(doc.details.valid_until) : 'Не указано'}</dd></div>
                  {item.resource && <div><dt>{RESOURCES[item.resource].capacity}</dt><dd>{doc.details.capacity || 'Не подтверждено'}</dd></div>}
                </dl>}
                <div className={s.itemFooter}>
                  <span className={s.effort}>{item.effort}</span><span className={s.price}><span>Стоимость получения</span><strong>По запросу</strong></span>
                </div>
                {owner && !print && <div className={s.actions}>
                  {doc?.own && doc.id && !IS_STATIC && <DocumentFile id={doc.id} title={item.title} name={doc.file_name} mime={doc.mime} />}
                  {!IS_STATIC && <ButtonLink size="sm" variant="ghost" to={uploadURL(item.kind, item.resource)}>Загрузить свой документ</ButtonLink>}
                  {selected.includes(item.id) ? <Button size="sm" variant="ghost" icon={X} onClick={() => { request.reset(); setSelected((prev) => prev.filter((v) => v !== item.id)); }}>Убрать из запроса</Button> : <Button size="sm" onClick={() => { request.reset(); setSelected((prev) => [...prev, item.id]); }}>Запросить обновление</Button>}
                </div>}
                {doc && <p className={s.note}>Файл принят модератором. Актуальность сведений проверяется отдельно.</p>}
              </div>
            </details>
          </article>;
        })}
      </section>;
    })}</div>}

    {owner && !print && (selected.length > 0 || saved) && <section className={s.request} aria-label="Запрос стоимости" data-no-print>
      <div><strong>Выбрано: {selected.length}</strong><span>Только выбранные позиции. Без списания средств.</span></div>
      <div className={s.actions}><Button variant="primary" size="sm" disabled={!selected.length || cancel.isPending} pending={request.isPending} pendingLabel="Сохраняем…" onClick={() => request.mutate()}>Запросить стоимость</Button>{saved && <Button size="sm" variant="ghost" onClick={() => cancel.mutate()} pending={cancel.isPending}>Отменить запрос</Button>}</div>
      {(request.error || cancel.error) && <p role="alert">{(request.error || cancel.error)?.message}</p>}
      {saved && <p role="status" className={s.success}>{unchanged ? `Запрос сохранён: ${saved.items.length} ${plural(saved.items.length, 'позиция', 'позиции', 'позиций')}. Цена согласуется отдельно.` : 'Выбор изменён. Запросите стоимость заново или отмените прежний запрос.'}{IS_STATIC && ' Демо-запрос хранится в этом браузере.'}</p>}
    </section>}

    <details className={s.help} open={print || undefined}><summary>Состав базы, стоимость и актуальность</summary>
      <ul><li>Базовый пакет включает открытые сведения, сценарии и расчёты. Официальные документы выбираются отдельно.</li><li>Цена зависит от доступности, редкости и сложности получения. Редкие сетевые и архивные сведения стоят дороже.</li><li>Свои документы можно загрузить бесплатно. Файлы проходят модерацию; право собственности автоматически не проверяется.</li><li>Дата и срок действия показываются у каждого документа. Недавняя дата тоже требует сверки изменений.</li><li>Пороги повторной сверки: кадастр и ТУ — 6 месяцев, ГПЗУ и договоры — 12, изыскания — 24, техпаспорт — 36, обследование и экспертиза — 60. Это правила сервиса, а не юридические сроки.</li></ul>
    </details>

    {!print && <div data-no-print><Modal open={catalogueOpen} title="Какие сведения вам нужны?" size="lg" onClose={() => setCatalogueOpen(false)} footer={<><span className={s.selectionCount}>Выбрано: {draft.length}</span>{owner ? <Button variant="primary" onClick={() => { setSelected(draft); request.reset(); setCatalogueOpen(false); }}>Применить выбор</Button> : <ButtonLink to="/account">В личный отчёт</ButtonLink>}<Button variant="ghost" onClick={() => setCatalogueOpen(false)}>Отмена</Button></>}>
      <p className={s.note}>Выбирайте документы поштучно. Стоимость согласуется до оплаты.</p>
      <div className={s.topics} aria-label="Категория сведений">{GROUPS.map((group) => <button key={group.id} type="button" aria-pressed={topic === group.id} onClick={() => setTopic(group.id)}><Icon as={group.icon} size={20} />{group.title}</button>)}</div>
      {topic === 'networks' && <div className={s.resources} aria-label="Выбор инженерной сети">{Object.entries(RESOURCE_NAMES).map(([key, title]) => <button key={key} type="button" aria-pressed={resource === key} onClick={() => setResource(key as UtilityResource)}>{title}</button>)}</div>}
      <div className={s.catalogue}>{candidates.map((item) => {
        const doc = matchingDocument(item, docs);
        return <div key={item.id} className={s.option}>
          <label><input type="checkbox" disabled={!owner} checked={draft.includes(item.id)} onChange={(e) => setDraft((prev) => e.target.checked ? [...prev, item.id] : prev.filter((v) => v !== item.id))} /><span><strong>{item.title}</strong><span>{doc ? 'Получен — можно запросить обновление' : item.description}</span></span></label>
          <div className={s.optionMeta}><span className={s.effort}>{item.effort}</span><span className={s.price}><span>Стоимость</span><strong>По запросу</strong></span></div>
        </div>;
      })}</div>
      {!owner && <p className={s.note}>Выбор и запрос стоимости доступны в вашем личном отчёте.</p>}
    </Modal></div>}
  </div>;
}
