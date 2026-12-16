export const products = {
  standard: 'Стандартный отчёт',
  extended: 'Расширенный отчёт',
  portfolio: 'Портфель',
};
export type Product = keyof typeof products;
export type Package = { id: number; product: Product; objects_limit: number; price_rub: number };

export const conditions = {
  good: 'Исправное',
  serviceable: 'Работоспособное',
  limited: 'Ограниченно работоспособное',
  emergency: 'Аварийное',
};
export type Condition = keyof typeof conditions;
export type OrderData = { product: Product; condition: Condition; rentable_m2: number };
export type OrderItem = Omit<OrderData, 'product'> & { building_id: number };

export function validItem(item: OrderItem, total: number) {
  return typeof item.condition === 'string' && Object.hasOwn(conditions, item.condition)
    && Number.isFinite(item.rentable_m2) && item.rentable_m2 > 0 && item.rentable_m2 <= total;
}
