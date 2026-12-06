import { AbstractControl, ValidatorFn } from '@angular/forms';

/**
 * Options and rules for the agent profile form. Shared by the agent's own
 * "Manage Agent Profile" page and the admin agent editor so both stay identical
 * (and match `UpdateAgentProfileRequest` on the API).
 */

export const AGENT_PHONE_PATTERN = /^\+?[0-9][0-9\s\-()]{6,19}$/;
export const INSTAGRAM_URL = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._\-\/]+\/?$/i;
export const FACEBOOK_URL = /^https:\/\/((www|m|web)\.)?(facebook|fb)\.com\/[A-Za-z0-9.\-_\/?=&%]+$/i;

export const AGENT_CURRENCIES = ['TZS', 'USD', 'EUR', 'GBP', 'KES', 'UGX'];

export const AGENT_SPECIALIZATIONS = [
  'Electronics', 'Fashion', 'Home Appliances', 'Wholesale Sourcing',
  'Documents', 'Food & Beverages', 'Medical Supplies', 'Furniture',
  'Fragile Items', 'Same-Day Delivery',
];

export interface AgentTransportOption {
  value: string;
  label: string;
  icon: string;
}

export const AGENT_TRANSPORT_OPTIONS: AgentTransportOption[] = [
  { value: 'air', label: 'Air Freight', icon: 'fa-solid fa-plane' },
  { value: 'sea', label: 'Sea Freight', icon: 'fa-solid fa-ship' },
];

export type AgentContactField = 'contact_phone' | 'whatsapp' | 'instagram' | 'facebook';

export const AGENT_CONTACT_ERRORS: Record<AgentContactField, string> = {
  contact_phone: 'Enter a valid phone number, for example +255 712 345 678.',
  whatsapp: 'Enter a valid WhatsApp number including the country code, for example +255 712 345 678.',
  instagram: 'Enter an Instagram username or a link such as https://instagram.com/youragency.',
  facebook: 'Enter a Facebook page link, for example https://facebook.com/youragency.',
};

/** Accepts a full link, a link without https://, or a bare username/@handle, and returns an https link. */
export function normalizeSocialLink(value: string | null | undefined, domain: string): string | null {
  const input = (value || '').trim();
  if (!input) return null;
  if (/^https?:\/\//i.test(input)) return input.replace(/^http:\/\//i, 'https://');
  if (/^((www|m|web)\.)?(instagram|facebook|fb)\.com\//i.test(input)) return `https://${input}`;
  return `https://${domain}/${input.replace(/^@/, '')}`;
}

export function socialLinkValidator(domain: string, pattern: RegExp): ValidatorFn {
  return (control: AbstractControl) => {
    const link = normalizeSocialLink(control.value, domain);
    return !link || pattern.test(link) ? null : { socialLink: true };
  };
}

/** Formats a number with thousands separators for display, e.g. 5000 -> "5,000". */
export function formatWithCommas(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const str = String(value).replace(/,/g, '');
  const num = parseFloat(str);
  if (isNaN(num)) return String(value);
  return num.toLocaleString('en-US');
}

/** Standard options first, then any value already saved on the profile that isn't a standard option. */
export function withSavedValues(options: string[], saved: string[]): string[] {
  return [...options, ...saved.filter(value => !options.includes(value))];
}
