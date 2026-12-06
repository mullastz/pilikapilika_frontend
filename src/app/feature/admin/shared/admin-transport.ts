/** Transport helpers shared by the admin Shipments and Containers & Batches pages. */

export type TransportMethod = 'air' | 'sea';

export const TRANSPORT_FILTER_OPTIONS: { value: '' | TransportMethod; label: string }[] = [
  { value: '', label: 'All transport' },
  { value: 'sea', label: 'Sea freight' },
  { value: 'air', label: 'Air freight' },
];

export function transportLabel(method: string | null | undefined): string {
  if (method === 'air') return 'Air';
  if (method === 'sea') return 'Sea';
  return '-';
}

/** Table badge for a transport method; null (plain "-") when it isn't set. */
export function transportBadge(method: string | null | undefined): { text: string; class: string } | null {
  if (method === 'air') return { text: 'Air', class: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300' };
  if (method === 'sea') return { text: 'Sea', class: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' };
  return null;
}

/** The client's name, or the name an agent entered for a client who hasn't joined yet. */
export function clientName(shipment: any): string {
  const user = shipment?.user;
  if (user) return `${user.firstname || ''} ${user.lastname || ''}`.trim() || user.email || '-';
  const invited = shipment?.customer_invitation;
  return invited?.name ? `${invited.name} (invited)` : '-';
}
