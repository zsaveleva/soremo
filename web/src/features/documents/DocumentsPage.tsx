import { useEffect, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/client';
import { useBuilding } from '../../api/queries';
import type { Doc, DocKind, DocumentDetails, UtilityResource } from '../../api/types';
import { upload } from '../../api/upload';
import { TopBar } from '../../app/TopBar';
import { AccuracyMeter, Badge, Button, ButtonLink, Field, FileDrop, Input, Select, Skeleton, Table, useToast } from '../../design/components';
import { formatBytes, formatDateShort } from '../../lib/format';
import { DOC_KIND_LABEL, REVIEW_LABEL, REVIEW_TONE } from '../../lib/labels';
import { useSession } from '../auth/session';
import s from './DocumentsPage.module.css';
import { freshness, INFORMATION, RESOURCES } from '../information/catalogue';

const MAX = 50 * 1024 * 1024;
const ACCEPT = '.pdf,.docx,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OK_EXT = /\.(pdf|docx|jpe?g|png)$/i;

type Item = {
  id: string;
  file: File;
  kind: DocKind;
  issuedOn: string;
  dateUnknown: boolean;
  details: DocumentDetails;
  progress?: number;
  error?: string;
  done?: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);

export function DocumentsPage() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const presetKind = params.get('kind');
  const presetResource = params.get('resource');
  const backReport = params.get('report');
  const { user, loading } = useSession();
  const { data: b } = useBuilding(id);
  const qc = useQueryClient();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [sending, setSending] = useState(false);
  const [providerRole, setProviderRole] = useState<'owner' | 'representative'>('owner');
  const [confirmed, setConfirmed] = useState(false);
  const existing = useQuery({
    queryKey: ['building-docs', id],
    enabled: !!user,
    queryFn: () => api<Doc[]>(`/buildings/${id}/documents`),
  });

  if (!loading && !user) return <Navigate to={`/login?next=/objects/${id}/documents`} replace />;

  const add = (files: File[]) =>
    setItems((xs) => [
      ...xs,
      ...files.map<Item>((file) => ({
        id: crypto.randomUUID(),
        file,
        kind: (presetKind && presetKind in DOC_KIND_LABEL ? presetKind : /паспорт/i.test(file.name) ? 'technical_passport' : /изыскан/i.test(file.name) ? 'engineering_survey' : /обслед|заключ/i.test(file.name) ? 'survey' : 'other') as DocKind,
        issuedOn: '',
        dateUnknown: false,
        details: { source_form: file.type.startsWith('image/') ? 'scan' : 'digital', resource: presetResource && presetResource in RESOURCES ? presetResource as UtilityResource : 'electricity' },
        error: !OK_EXT.test(file.name)
          ? 'Формат не подходит: нужны PDF, DOCX, JPG или PNG'
          : file.size > MAX
            ? `Файл ${formatBytes(file.size)} — больше 50 МБ. Сожмите или разделите на части`
            : undefined,
      })),
    ]);
  const patch = (iid: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === iid ? { ...x, ...p } : x)));

  const ready = items.filter((i) => !i.error && !i.done);
  const missingDate = ready.some((i) => !i.issuedOn && !i.dateUnknown);

  const send = async () => {
    setSending(true);
    let sent = 0;
    for (const it of ready) {
      const form = new FormData();
      form.set('kind', it.kind);
      form.set('issued_on', it.issuedOn);
      form.set('date_unknown', String(it.dateUnknown));
      form.set('source_form', it.details.source_form ?? 'digital');
      form.set('issuer', it.details.issuer ?? '');
      form.set('valid_until', it.details.valid_until ?? '');
      form.set('provider_role', providerRole);
      if (it.kind === 'network_tu' || it.kind === 'network_contract') {
        form.set('resource', it.details.resource ?? 'electricity');
        form.set('capacity', it.details.capacity ?? '');
      }
      form.set('file', it.file);
      try {
        await upload<Doc>(`/buildings/${id}/documents`, form, (p) => patch(it.id, { progress: p }));
        patch(it.id, { done: true, progress: 100 });
        sent++;
      } catch (e) {
        patch(it.id, { error: e instanceof ApiError ? (e.fields.file ?? e.fields.issued_on ?? e.message) : 'Не удалось загрузить: нет связи', progress: undefined });
      }
    }
    setSending(false);
    if (sent) {
      toast({ tone: 'done', message: sent === 1 ? 'Документ отправлен на проверку' : `Документы отправлены на проверку: ${sent}` });
      setItems((xs) => xs.filter((x) => !x.done));
      void qc.invalidateQueries({ queryKey: ['building-docs', id] });
      void qc.invalidateQueries({ queryKey: ['building', id] });
      void qc.invalidateQueries({ queryKey: ['my-documents'] });
    }
  };

  return (
    <>
      <TopBar />
      <main className={s.page}>
        <ButtonLink to={backReport ? `/reports/${encodeURIComponent(backReport)}` : `/map?b=${id}`} variant="ghost" size="sm" className={s.back}>
          {backReport ? 'К отчёту' : 'К объекту'}
        </ButtonLink>
        <h1 className={s.title}>Документы по объекту</h1>
        {b ? <p className={s.addr}>{b.address}{b.name ? `, ${b.name}` : ''}</p> : <Skeleton width={260} height={20} />}
        <p className={s.intro}>Добавьте электронный документ, скан или фото бумажного оригинала. Дату и источник можно указать по читаемым реквизитам.</p>

        {b && (
          <div className={s.meter}>
            <AccuracyMeter
              level={b.accuracy.level}
              hint={
                b.accuracy.level === 'high'
                  ? 'Принято техобследование: отчёт по объекту можно пересчитать бесплатно.'
                  : 'Техническое обследование и экспертиза уточняют расчёт после проверки. ГПЗУ, документы сетей и техпаспорт дополняют сведения, но сами по себе не подтверждают техническое состояние.'
              }
            />
          </div>
        )}

        <section className={s.section} aria-labelledby="up-h">
          <h2 id="up-h" className={s.h2}>
            Загрузить
          </h2>
          <Field label="Кто предоставляет документы">
            {(p) => <Select {...p} value={providerRole} disabled={sending} onChange={(e) => setProviderRole(e.target.value as 'owner' | 'representative')}><option value="owner">Собственник</option><option value="representative">Представитель собственника</option></Select>}
          </Field>
          <FileDrop
            files={items.map((i) => ({ id: i.id, file: i.file, progress: i.progress, error: i.error }))}
            onAdd={add}
            onRemove={(iid) => setItems((xs) => xs.filter((x) => x.id !== iid))}
            accept={ACCEPT}
            disabled={sending}
            hint="PDF, DOCX, JPG или PNG, до 50 МБ каждый. Подойдут сканы и чёткие фото всех страниц."
          />
          {ready.length > 0 && (
            <ul className={s.meta}>
              {ready.map((it) => (
                <li key={it.id} className={s.metaRow}>
                  <span className={s.fname}>{it.file.name}</span>
                  <Field label="Тип документа">
                    {(p) => (
                      <Select {...p} value={it.kind} disabled={sending} onChange={(e) => patch(it.id, { kind: e.target.value as DocKind })}>
                        {Object.entries(DOC_KIND_LABEL).map(([kind,label]) => <option key={kind} value={kind}>{label}</option>)}
                      </Select>
                    )}
                  </Field>
                  <Field label="Вид оригинала">
                    {(p) => <Select {...p} value={it.details.source_form ?? 'digital'} disabled={sending} onChange={(e) => patch(it.id, { details: { ...it.details, source_form: e.target.value as DocumentDetails['source_form'] } })}><option value="digital">Электронный документ</option><option value="scan">Скан или фото печатного документа</option><option value="handwritten">Бумага с рукописными записями</option></Select>}
                  </Field>
                  {it.details.source_form !== 'digital' && <div className={s.paperUpload}><UploadOriginal file={it.file} /><p className={s.note}>Оригинал сохраняется как источник. Нечитаемые реквизиты оставьте пустыми: сведения из бумажного документа требуют ручной сверки.</p></div>}
                  <div className={s.dateField}>
                  <Field label="Дата документа" error={!it.issuedOn && missingDate && sending ? 'Укажите дату' : undefined}>
                    {(p) => (
                      <Input {...p} type="date" max={today()} min="1800-01-01" value={it.issuedOn} disabled={sending || it.dateUnknown} onChange={(e) => patch(it.id, { issuedOn: e.target.value })} />
                    )}
                  </Field>
                  <label className={s.unknownDate}><input type="checkbox" checked={it.dateUnknown} disabled={sending} onChange={(e) => patch(it.id, { dateUnknown: e.target.checked, issuedOn: e.target.checked ? '' : it.issuedOn })} />Дата не указана или не читается</label>
                  </div>
                  <Field label="Кем выдан документ">
                    {(p) => <Input {...p} value={it.details.issuer ?? ''} maxLength={200} disabled={sending} onChange={(e) => patch(it.id, { details: { ...it.details, issuer: e.target.value } })} />}
                  </Field>
                  <Field label="Действует до (если указано)" error={it.details.valid_until && it.details.valid_until < it.issuedOn ? 'Дата окончания раньше даты документа' : undefined}>
                    {(p) => <Input {...p} type="date" min={it.issuedOn || undefined} value={it.details.valid_until ?? ''} disabled={sending} onChange={(e) => patch(it.id, { details: { ...it.details, valid_until: e.target.value } })} />}
                  </Field>
                  {(it.kind === 'network_tu' || it.kind === 'network_contract') && <>
                    <Field label="Инженерная сеть">
                      {(p) => <Select {...p} value={it.details.resource ?? 'electricity'} disabled={sending} onChange={(e) => patch(it.id, { details: { ...it.details, resource: e.target.value as UtilityResource, capacity: '' } })}>{Object.entries(RESOURCES).map(([value,r]) => <option key={value} value={value}>{r.title}</option>)}</Select>}
                    </Field>
                    <Field label={RESOURCES[it.details.resource ?? 'electricity'].capacity}>
                      {(p) => <Input {...p} maxLength={200} value={it.details.capacity ?? ''} disabled={sending} onChange={(e) => patch(it.id, { details: { ...it.details, capacity: e.target.value } })} />}
                    </Field>
                  </>}
                </li>
              ))}
            </ul>
          )}
          <label className={s.confirm}><input type="checkbox" checked={confirmed} disabled={sending} onChange={(e) => setConfirmed(e.target.checked)} />Подтверждаю, что я собственник или уполномоченный представитель и могу предоставить эти документы для анализа объекта.</label>
          <div className={s.actions}>
            <Button variant="primary" disabled={!ready.length || missingDate || !confirmed || ready.some((i) => !!i.details.valid_until && i.details.valid_until < i.issuedOn)} onClick={send} pending={sending} pendingLabel="Загружаем…">
              Отправить на проверку
            </Button>
            <p className={s.note}>
              {ready.length && missingDate
                ? 'Укажите дату или отметьте, что она неизвестна.'
                : !confirmed ? 'Подтвердите право предоставлять документы.' : 'Файлы проходят модерацию. Проверка документа не подтверждает право собственности и не заменяет сверку с источником.'}
            </p>
          </div>
        </section>

        <section className={s.section} aria-labelledby="ex-h">
          <h2 id="ex-h" className={s.h2}>
            Загруженные
          </h2>
          {existing.error ? <p role="alert">{existing.error.message} <Button variant="ghost" onClick={() => existing.refetch()}>Повторить</Button></p> : !existing.data ? (
            <Skeleton height={80} />
          ) : (
            <Table
              rows={existing.data}
              rowKey={(d) => d.id}
              empty="По этому объекту документов пока нет."
              columns={[
                {
                  key: 'f',
                  header: 'Файл',
                  render: (d) => (
                    <span className={s.fileCell}>
                      <span>{d.file_name}</span>
                      <span className={s.sub}>
                        {DOC_KIND_LABEL[d.kind]} {d.issued_on ? `от ${formatDateShort(d.issued_on)}` : '— дата неизвестна'}, {formatBytes(d.size)}
                      </span>
                      {d.details?.issuer && <span className={s.sub}>Источник: {d.details.issuer}</span>}
                      {d.details?.resource && <span className={s.sub}>{RESOURCES[d.details.resource].title}{d.details.capacity ? ` · ${d.details.capacity}` : ' · Мощность не указана'}</span>}
                      {d.details?.valid_until && <span className={s.sub}>Действует до {formatDateShort(d.details.valid_until)}</span>}
                    </span>
                  ),
                },
                { key: 'd', header: 'Загружен', render: (d) => formatDateShort(d.created_at) },
                {
                  key: 's',
                  header: 'Статус',
                  render: (d) => (
                    <span className={s.fileCell}>
                      <Badge tone={REVIEW_TONE[d.status]}>{REVIEW_LABEL[d.status]}</Badge>
                      {(() => { const item = INFORMATION.find((i) => i.kind === d.kind); const f = freshness({ issued_on: d.issued_on, details: d.details ?? {} }, item ?? { months: 12 }, today()); return <Badge tone={f.tone}>{f.label}</Badge>; })()}
                      {d.review_comment && <span className={s.sub}>{d.review_comment}</span>}
                    </span>
                  ),
                },
              ]}
            />
          )}
        </section>
      </main>
    </>
  );
}

function UploadOriginal({ file }: { file: File }) {
  const [url, setURL] = useState('');
  useEffect(() => { const value = URL.createObjectURL(file); setURL(value); return () => URL.revokeObjectURL(value); }, [file]);
  if (!url) return null;
  return file.type.startsWith('image/') ? <img className={s.originalPreview} src={url} alt="Предпросмотр бумажного оригинала" /> : file.type === 'application/pdf' ? <iframe className={s.originalPreview} src={url} title="Предпросмотр бумажного оригинала" /> : null;
}
