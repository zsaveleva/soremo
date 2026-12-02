import type { DocKind, DossierDocument, UtilityResource } from '../../api/types';

export const RESOURCES: Record<UtilityResource, { title: string; capacity: string }> = {
  electricity: { title: 'Электроснабжение', capacity: 'Выделенная мощность, кВт' },
  gas: { title: 'Газоснабжение', capacity: 'Максимальный расход газа, м³/ч' },
  water: { title: 'Вода и водоотведение', capacity: 'Лимиты водоснабжения / водоотведения, м³/сут' },
  heat: { title: 'Теплоснабжение', capacity: 'Тепловая нагрузка, Гкал/ч' },
};
export type InformationItem = { id: string; kind: DocKind; title: string; resource?: UtilityResource; group: 'land' | 'networks' | 'technical'; source: string; description: string; effort: 'Стандартный поиск' | 'Сложное получение' | 'Редкие сведения'; months: number };

export const INFORMATION: InformationItem[] = [
  { id: 'urban_plan', kind: 'urban_plan', title: 'Градостроительный план (ГПЗУ)', group: 'land', source: 'Уполномоченный орган / собственник', description: 'Границы допустимого размещения, параметры застройки и ограничения участка.', effort: 'Сложное получение', months: 12 },
  { id: 'cadastral_plan', kind: 'cadastral_plan', title: 'Кадастровый план / выписка ЕГРН', group: 'land', source: 'ЕГРН / собственник', description: 'Кадастровые сведения, границы и характеристики участка и здания. Контур OSM не заменяет кадастровый план.', effort: 'Стандартный поиск', months: 6 },
  ...Object.entries(RESOURCES).flatMap(([resource, { title }]) => [
    { id: `network_tu:${resource}`, kind: 'network_tu' as const, title: `${title}: технические условия`, resource: resource as UtilityResource, group: 'networks' as const, source: 'Сетевая организация / собственник', description: 'Мощность или лимит, точка подключения, мероприятия и срок действия ТУ.', effort: 'Редкие сведения' as const, months: 6 },
    { id: `network_contract:${resource}`, kind: 'network_contract' as const, title: `${title}: договор присоединения`, resource: resource as UtilityResource, group: 'networks' as const, source: 'Сетевая организация / собственник', description: 'Договор, условия подключения и документы об исполнении обязательств.', effort: 'Редкие сведения' as const, months: 12 },
  ]),
  { id: 'technical_passport', kind: 'technical_passport', title: 'Технический паспорт', group: 'technical', source: 'БТИ / собственник', description: 'Планы этажей, экспликации и фактические характеристики здания.', effort: 'Сложное получение', months: 36 },
  { id: 'engineering_survey', kind: 'engineering_survey', title: 'Результаты инженерных изысканий', group: 'technical', source: 'Изыскательская организация / собственник', description: 'Геодезия, геология, экология и другие выполненные изыскания — состав проверяется по документу.', effort: 'Редкие сведения', months: 24 },
  { id: 'survey', kind: 'survey', title: 'Техническое обследование', group: 'technical', source: 'Обследующая организация / собственник', description: 'Состояние конструкций и инженерных систем, дефекты и выводы о допустимых работах.', effort: 'Редкие сведения', months: 60 },
  { id: 'expertise', kind: 'expertise', title: 'Экспертиза', group: 'technical', source: 'Экспертная организация / собственник', description: 'Заключение и область проведённой экспертизы.', effort: 'Редкие сведения', months: 60 },
];

export function matchingDocument(item: InformationItem, docs: DossierDocument[]) {
  return docs.filter((d) => d.kind === item.kind && d.details.resource === item.resource)
    .sort((a, b) => b.issued_on.localeCompare(a.issued_on))[0];
}

export function freshness(doc: Pick<DossierDocument, 'issued_on' | 'details'> | undefined, item: Pick<InformationItem, 'months'>, asOf: string) {
  if (!doc) return { label: 'Не получено', tone: 'neutral' as const, outdated: false };
  if (doc.details.valid_until && doc.details.valid_until < asOf.slice(0, 10)) return { label: 'Срок действия истёк', tone: 'rejected' as const, outdated: true };
  if (!doc.issued_on) return { label: 'Дата неизвестна', tone: 'pending' as const, outdated: true };
  const date = Date.parse(doc.issued_on + 'T00:00:00Z');
  const now = Date.parse(asOf.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(date) || !Number.isFinite(now) || date > now) return { label: 'Дата требует проверки', tone: 'pending' as const, outdated: true };
  if (now - date > item.months * 30.4375 * 86400000) return { label: 'Требует актуализации', tone: 'pending' as const, outdated: true };
  return { label: 'Нужна сверка изменений', tone: 'pending' as const, outdated: false };
}
