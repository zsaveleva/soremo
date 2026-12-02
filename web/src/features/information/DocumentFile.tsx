import { useEffect, useState } from 'react';
import { getAccessToken, refreshSession } from '../../api/client';
import { Button, Modal } from '../../design/components';
import s from './InformationDossier.module.css';

export function DocumentFile({ id, publicPath, title, name, mime, buttonLabel = 'Открыть документ' }: { id?: string; publicPath?: string; title: string; name?: string; mime?: string; buttonLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [url, setURL] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    if (publicPath?.startsWith('/demo-documents/')) {
      setURL(import.meta.env.BASE_URL + publicPath.slice(1)); setError(false); return;
    }
    if (!id) { setError(true); return; }
    const controller = new AbortController();
    let url = '';
    let stopped = false;
    setURL(''); setError(false);
    const load = async () => {
      const fetchFile = () => fetch(`/api/v1/documents/${encodeURIComponent(id)}/file`, { credentials: 'include', headers: { Authorization: `Bearer ${getAccessToken()}` }, signal: controller.signal });
      let response = await fetchFile();
      if (response.status === 401 && await refreshSession()) response = await fetchFile();
      if (!response.ok) throw new Error('file unavailable');
      const blob = await response.blob();
      if (!stopped) { url = URL.createObjectURL(blob); setURL(url); }
    };
    void load().catch(() => { if (!stopped) setError(true); });
    return () => { stopped = true; controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [open, id, publicPath]);
  return <>
    <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{buttonLabel}</Button>
    <Modal open={open} title={title} size="lg" onClose={() => setOpen(false)} footer={<Button onClick={() => setOpen(false)}>Закрыть</Button>}>
      {error ? <p role="alert">Документ недоступен. Повторно откройте окно или проверьте вход в аккаунт.</p> : !url ? <p role="status">Загружаем документ…</p> : <>
        {mime === 'application/pdf' ? <iframe className={s.filePreview} src={url} title={`Документ: ${title}`} /> : mime?.startsWith('image/') ? <img className={s.fileImage} src={url} alt={title} /> : <p>Этот формат открывается после скачивания.</p>}
        <a href={url} download={name ?? 'document'}>Скачать исходный файл</a>
      </>}
    </Modal>
  </>;
}
