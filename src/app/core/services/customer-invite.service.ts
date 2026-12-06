import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { ApiService } from './api.service';
import { SITE_URL } from './seo.service';

/** A parcel an agent registered for a customer, as the invite link shows it. */
export interface InviteShipment {
  id: string;
  title: string | null;
  tracking_number: string;
  status: string;
  transport_method: string | null;
  quantity: number | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerInviteDetails {
  id: string;
  customer_name: string;
  accepted: boolean;
  agent: { uuid: string; name: string; profile_photo: string | null } | null;
  shipments: InviteShipment[];
}

export interface PendingCustomerInvite {
  id: string;
  token: string;
}

/** Invite opened before signing in: accepted once the visitor signs up or signs in. */
const PENDING_KEY = 'pending_customer_invite';

/** The page a customer opens from the agent's invite. */
export function customerInviteLink(origin: string, id: string, token: string): string {
  return `${origin}/invite/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`;
}

/**
 * Invite links agents send to customers they generated a QR code for. The link shows the parcel
 * without an account; signing up or signing in from it adds the parcel to that account.
 */
@Injectable({ providedIn: 'root' })
export class CustomerInviteService {
  private readonly api = inject(ApiService);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** The link the agent shares, on the site the agent is using. */
  link(id: string, token: string): string {
    return customerInviteLink(this.browser ? this.document.location.origin : SITE_URL, id, token);
  }

  details(id: string, token: string) {
    return this.api.get<{ data: CustomerInviteDetails }>(`customer-invitations/${encodeURIComponent(id)}`, { token });
  }

  accept(id: string, token: string) {
    return this.api.post<{ message: string; data: { accepted: boolean; agent_uuid: string } }>(
      `customer-invitations/${encodeURIComponent(id)}/accept`, { token });
  }

  /** For the agent: the invite again, to re-share it with the customer. */
  agentInvite(id: string) {
    return this.api.get<{ data: { id: string; token: string; customer_name: string; customer_phone: string; accepted: boolean } }>(
      `agency/customer-invitations/${encodeURIComponent(id)}`);
  }

  remember(invite: PendingCustomerInvite): void {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(invite)); } catch { /* storage unavailable */ }
  }

  pending(): PendingCustomerInvite | null {
    try {
      const value = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
      return value && typeof value.id === 'string' && typeof value.token === 'string' ? value : null;
    } catch { return null; }
  }

  clearPending(): void {
    try { localStorage.removeItem(PENDING_KEY); } catch { /* storage unavailable */ }
  }
}
