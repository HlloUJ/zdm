import defaultProductImage from '@/pages/store-services/default-image.png';
import type { ConfirmationIssue } from '@/services/storeSalesOrders';
import { request } from '@/services/http';
import type { OrderLine, Product } from './model';

const orderPath = '/store/sales-orders';
const imagePath = orderPath + '/cashier/images';
type CatalogProduct = Omit<Product, 'picture'> & { imageUrl: string | null };

function toProduct(product: CatalogProduct): Product {
  return {
    ...product,
    picture: product.imageUrl ? { url: product.imageUrl }
      : product.kind === '服务' ? { icon: 'install' } : { url: defaultProductImage },
  };
}

export async function searchCashierCatalog(
  context: string, query: { keyword: string } | { product: string }, signal?: AbortSignal,
) {
  const params = new URLSearchParams({ context, ...query });
  const data = await request<{ products: CatalogProduct[]; pairings: CatalogProduct[] }>(
    orderPath + '/cashier/catalog?' + params, { signal },
  );
  return { products: data.products.map(toProduct), pairings: data.pairings.map(toProduct) };
}

export interface CashierOwner { id: string; name: string }

export function listCashierOwners(context: string, signal: AbortSignal) {
  return request<CashierOwner[]>(orderPath + '/cashier/owners?' + new URLSearchParams({ context }), { signal });
}

export interface Checkout {
  ownerAccountId: string;
  note: string;
  contact: {
    name: string;
    phone: string;
    recipientName: string;
    recipientPhone: string;
    regionCode: string;
    region: string;
    detail: string;
  };
}

export interface CustomerCheck { found: boolean; name: string | null; purchases: number }

export function checkCustomer(context: string, ownerAccountId: string, phone: string, signal: AbortSignal) {
  return request<CustomerCheck>(orderPath + '/cashier/customer', {
    method: 'POST', signal, body: JSON.stringify({ context, ownerAccountId, phone }),
  });
}

interface SavedLine {
  lineId: string;
  product: string | null;
  spec: string | null;
  name: string;
  specification: string;
  imageUrl: string | null;
  specImageUrl?: string | null;
  cents: number;
  quantity: number;
  customized: boolean;
  manualEntry: boolean;
}

export interface EditOrder extends Checkout {
  issues?: ConfirmationIssue[];
  id: string;
  number: string;
  version: string;
  ownerName: string;
  lines: OrderLine[];
}

export async function loadSalesOrder(context: string, id: string, signal: AbortSignal, action: 'edit' | 'copy'): Promise<EditOrder> {
  const data = await request<Omit<EditOrder, 'lines'> & { lines: SavedLine[] }>(
    orderPath + '/' + id + '/' + action + '?' + new URLSearchParams({ context }), { signal },
  );
  if (data.id !== id || !data.version) throw new Error('订单已变化，请刷新列表');
  return {
    ...data,
    lines: data.lines.map(({ lineId, product, spec, imageUrl, ...line }): OrderLine => {
      const kind = product?.startsWith('service:') ? '服务' : product?.startsWith('finished:') ? '成品现货'
        : product?.startsWith('accessory:') ? '配件' : undefined;
      return {
        ...line, id: 'saved-' + lineId,
        lineId: action === 'edit' ? lineId : undefined,
        copiedLineId: action === 'copy' && !product ? lineId : undefined,
        productId: product ?? undefined, specId: spec ?? undefined, kind,
        imageUrl,
        picture: line.specImageUrl ? { url: line.specImageUrl } : imageUrl ? { url: imageUrl } : kind === '服务' ? { icon: 'install' } : { url: defaultProductImage },
        fixedQuantity: kind === '服务' || (!product && !line.manualEntry),
        quantityLimit: 2_147_483_647,
      };
    }),
  };
}

function shown(line: OrderLine) {
  if (!line.productId || line.kind === '服务') return undefined;
  return { name: line.name, specification: line.specification, imageUrl: line.imageUrl ?? null,
    specImageUrl: line.specImageUrl ?? null };
}

function orderLines(lines: OrderLine[], creating = false) {
  return lines.map(line => {
    const { lineId, copiedLineId, productId, specId, name, specification, imageId, cents, quantity, customized } = line;
    return {
      lineId, copiedLineId, product: productId, spec: specId, cents, quantity, customized: Boolean(customized),
      shown: creating ? shown(line) : undefined,
      ...(specId || lineId ? {} : { name, specification, imageId }),
    };
  });
}

export async function checkSalesLines(context: string, lines: OrderLine[]) {
  const selected = lines.filter(line => line.productId).map(line => ({
    product: line.productId, spec: line.specId, shown: shown(line), cents: line.cents, quantity: line.quantity,
  }));
  type Issues = Record<string, NonNullable<OrderLine['issue']>>;
  if (!selected.length) return {} as Issues;
  return request<Issues>(orderPath + '/cashier/check', {
    method: 'POST', body: JSON.stringify({ context, lines: selected }),
  });
}

export function createSalesOrder(context: string, requestId: string, checkout: Checkout, lines: OrderLine[], copyFrom?: string) {
  return request<{ id: string; number: string }>(orderPath, {
    method: 'POST', body: JSON.stringify({ context, requestId, copyFrom, ...checkout, lines: orderLines(lines, true) }),
  });
}

export function updateSalesOrder(context: string, edit: EditOrder, checkout: Checkout, lines: OrderLine[]) {
  return request<{ id: string; number: string }>(orderPath + '/' + edit.id, {
    method: 'PUT', body: JSON.stringify({ context, version: edit.version, ...checkout, lines: orderLines(lines) }),
  });
}

export function uploadCashierImage(context: string, file: File) {
  const body = new FormData();
  body.append('file', file);
  return request<number>(imagePath + '?' + new URLSearchParams({ context }), { method: 'POST', body });
}

export function discardCashierImage(context: string, image: { imageId?: number; pictureUrl?: string }) {
  if (image.pictureUrl?.startsWith('blob:')) URL.revokeObjectURL(image.pictureUrl);
  if (image.imageId == null) return;
  const params = new URLSearchParams({ context, mediaId: String(image.imageId) });
  // Unreferenced temporary uploads are also eligible for the existing media cleanup job.
  void request(imagePath + '?' + params, { method: 'DELETE' }).catch(() => undefined);
}
