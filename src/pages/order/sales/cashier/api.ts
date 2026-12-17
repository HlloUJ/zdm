import defaultProductImage from '@/pages/store-services/default-image.png';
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

export function createSalesOrder(context: string, requestId: string, checkout: Checkout, lines: OrderLine[]) {
  return request<{ id: string; number: string }>(orderPath, {
    method: 'POST',
    body: JSON.stringify({
      context, requestId, ...checkout,
      lines: lines.map(({ productId, specId, name, specification, imageId, cents, quantity, customized }) => ({
        product: productId, spec: specId, cents, quantity, customized: Boolean(customized),
        ...(specId ? {} : { name, specification, imageId }),
      })),
    }),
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
