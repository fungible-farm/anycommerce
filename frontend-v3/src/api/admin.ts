// Staff side of the REST API (/admin/api/v1): only what the orders desk needs.
import { ApiClient } from '@/api';
import type { Order } from '@/types';

const TOKEN = 'staff-token';

export class AdminClient extends ApiClient {
  signedIn(): boolean {
    return !!sessionStorage.getItem(TOKEN);
  }

  login(shop: string, email: string, password: string): Promise<void> {
    return this.open('/auth/login', { shop, email, password });
  }

  /** Exchange an Entra access token; the role comes from Entra (403 without one). */
  loginEntra(shop: string, access_token: string): Promise<void> {
    return this.open('/auth/entra', { shop, access_token });
  }

  private async open(path: string, credentials: object): Promise<void> {
    const { token } = await this.request<{ token: string }>('POST', path, credentials);
    sessionStorage.setItem(TOKEN, token); // this tab only
  }

  /** Ends the session on the server; the tab forgets it even if that fails. */
  async logout(): Promise<void> {
    try {
      await this.request('POST', '/auth/logout');
    } finally {
      this.forget();
    }
  }

  forget() {
    sessionStorage.removeItem(TOKEN);
  }

  /** Newest first; `before` = last order id of the previous page. */
  orders(limit: number, before?: string): Promise<Order[]> {
    return this.request('GET', `/orders?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ''}`);
  }

  /** Marks every line shipped and queues the "shipped" email. */
  fulfill(id: string, tracking: string): Promise<Order> {
    return this.request('POST', `/orders/${encodeURIComponent(id)}/fulfill`, { tracking: tracking || null });
  }
}

export const admin = new AdminClient({ baseUrl: '/admin/api/v1', token: () => sessionStorage.getItem(TOKEN) });
