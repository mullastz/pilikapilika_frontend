import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminAgentWithProfile, AdminService } from '../../../../core/services/admin.service';
import { ToastService } from '../../../../core/services/toast.service';
import { UpdateAgentProfileRequest } from '../../../../core/interfaces/auth.interface';
import {
  AGENT_CONTACT_ERRORS, AGENT_CURRENCIES, AGENT_PHONE_PATTERN, AGENT_SPECIALIZATIONS, AGENT_TRANSPORT_OPTIONS,
  AgentContactField, AgentTransportOption, FACEBOOK_URL, INSTAGRAM_URL, formatWithCommas, normalizeSocialLink,
  socialLinkValidator, withSavedValues,
} from '../../../../shared/agent-profile/agent-profile-fields';
import { firstApiError } from '../../shared/account-form/account-form';
import {
  AGENT_VERIFICATION_LABELS, AgentVerificationState, agentVerificationState, reverifyActionLabel, verificationErrorMessage,
} from '../agent-verification';

/**
 * Admin editor for an agent's profile. Same fields, options and rules as the
 * agent's own "Manage Agent Profile" page.
 */
@Component({
  selector: 'app-admin-agent-profile-editor',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './agent-profile-editor.html',
})
export class AdminAgentProfileEditor implements OnInit {
  @Input({ required: true }) agentId!: number;
  @Output() saved = new EventEmitter<AdminAgentWithProfile>();
  @Output() cancelled = new EventEmitter<void>();
  /** The agent after a successful Re-verify (the editor stays open). */
  @Output() reverified = new EventEmitter<AdminAgentWithProfile>();

  private fb = inject(FormBuilder);
  private adminService = inject(AdminService);
  private toast = inject(ToastService);

  agent = signal<AdminAgentWithProfile | null>(null);
  loading = signal(true);
  loadError = signal('');
  saving = signal(false);
  serverError = signal('');

  currencies = AGENT_CURRENCIES;
  specializationOptions = AGENT_SPECIALIZATIONS;
  transportOptions: AgentTransportOption[] = AGENT_TRANSPORT_OPTIONS;
  selectedSpecializations = signal<string[]>([]);
  selectedTransport = signal<string[]>([]);
  basePriceRaw = '';

  form = this.fb.nonNullable.group({
    availability_status: ['available'],
    base_price: [null as number | null, [Validators.required, Validators.min(0)]],
    currency: ['TZS'],
    avg_delivery_time: ['', Validators.maxLength(50)],
    bio: ['', Validators.maxLength(1000)],
    contact_phone: ['', Validators.pattern(AGENT_PHONE_PATTERN)],
    whatsapp: ['', Validators.pattern(AGENT_PHONE_PATTERN)],
    instagram: ['', socialLinkValidator('instagram.com', INSTAGRAM_URL)],
    facebook: ['', socialLinkValidator('facebook.com', FACEBOOK_URL)],
    id_number: ['', Validators.maxLength(50)],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.adminService.getAgentProfile(this.agentId).subscribe({
      next: agent => {
        this.populate(agent);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(firstApiError(err, 'Could not load this agent profile.'));
        this.loading.set(false);
      },
    });
  }

  /** Fills the form from the saved profile; an agent who never saved one gets the same defaults as the agent page. */
  populate(agent: AdminAgentWithProfile): void {
    this.agent.set(agent);
    const profile = agent.agent_profile;
    const basePrice = profile?.base_price ?? null;
    this.basePriceRaw = basePrice !== null ? String(basePrice).replace(/,/g, '') : '';
    this.form.reset({
      availability_status: profile?.availability_status || 'available',
      base_price: basePrice !== null ? Number(basePrice) : null,
      currency: profile?.currency || 'TZS',
      avg_delivery_time: profile?.avg_delivery_time || '',
      bio: profile?.bio || '',
      contact_phone: profile?.contact_phone || '',
      whatsapp: profile?.whatsapp || '',
      instagram: profile?.instagram || '',
      facebook: profile?.facebook || '',
      id_number: profile?.id_number || '',
    });

    const specializations = Array.isArray(profile?.specializations) ? profile!.specializations : [];
    const transport = Array.isArray(profile?.transport_methods) ? profile!.transport_methods : [];
    this.selectedSpecializations.set([...specializations]);
    this.selectedTransport.set([...transport]);
    // Show values saved earlier that aren't standard options, so they can be seen and removed.
    this.specializationOptions = withSavedValues(AGENT_SPECIALIZATIONS, specializations);
    this.transportOptions = [
      ...AGENT_TRANSPORT_OPTIONS,
      ...transport
        .filter(value => !AGENT_TRANSPORT_OPTIONS.some(option => option.value === value))
        .map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1), icon: 'fa-solid fa-truck' })),
    ];
  }

  readonly reverifying = signal(false);

  get verificationState(): AgentVerificationState | null {
    const agent = this.agent();
    return agent ? agentVerificationState(agent) : null;
  }

  get verificationStatus() {
    const state = this.verificationState;
    return state ? AGENT_VERIFICATION_LABELS[state] : null;
  }

  get reverifyLabel(): string {
    const state = this.verificationState;
    return state ? reverifyActionLabel(state) : 'Verify now';
  }

  /** Re-applies verification using the saved profile (an earlier one may have only partly gone through). */
  reverify(): void {
    const agent = this.agent();
    if (!agent || this.reverifying()) return;
    this.reverifying.set(true);
    this.adminService.reverifyAgent(agent.id).subscribe({
      next: res => {
        this.reverifying.set(false);
        this.agent.set({ ...agent, ...res.data.agent });
        this.toast.success(res.message || 'Agent verified');
        this.reverified.emit(this.agent()!);
      },
      error: (err: HttpErrorResponse) => {
        this.reverifying.set(false);
        this.toast.error(verificationErrorMessage(err, 'Failed to re-verify agent'));
      },
    });
  }

  formatWithCommas(value: string | number | null | undefined): string {
    return formatWithCommas(value);
  }

  onBasePriceInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const raw = input.value.replace(/[^0-9]/g, '');
    this.basePriceRaw = raw;
    this.form.controls.base_price.setValue(raw ? parseFloat(raw) : null);
    this.form.controls.base_price.markAsTouched();
    input.value = formatWithCommas(raw);
  }

  basePriceInvalid(): boolean {
    const control = this.form.controls.base_price;
    return control.invalid && control.touched;
  }

  contactError(field: AgentContactField): string {
    const control = this.form.controls[field];
    return control.invalid && control.touched ? AGENT_CONTACT_ERRORS[field] : '';
  }

  isSpecializationSelected(spec: string): boolean {
    return this.selectedSpecializations().includes(spec);
  }

  toggleSpecialization(spec: string): void {
    this.selectedSpecializations.update(list => list.includes(spec) ? list.filter(s => s !== spec) : [...list, spec]);
  }

  isTransportSelected(value: string): boolean {
    return this.selectedTransport().includes(value);
  }

  toggleTransport(value: string): void {
    this.selectedTransport.update(list => list.includes(value) ? list.filter(t => t !== value) : [...list, value]);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const payload: UpdateAgentProfileRequest = {
      availability_status: value.availability_status as UpdateAgentProfileRequest['availability_status'],
      base_price: value.base_price ?? undefined,
      currency: value.currency,
      avg_delivery_time: value.avg_delivery_time.trim() || null,
      bio: value.bio.trim() || null,
      contact_phone: value.contact_phone.trim() || null,
      whatsapp: value.whatsapp.trim() || null,
      instagram: normalizeSocialLink(value.instagram, 'instagram.com'),
      facebook: normalizeSocialLink(value.facebook, 'facebook.com'),
      id_number: value.id_number.trim() || null,
      specializations: this.selectedSpecializations(),
      transport_methods: this.selectedTransport(),
    };

    this.saving.set(true);
    this.serverError.set('');
    this.adminService.updateAgentProfile(this.agentId, payload).subscribe({
      next: res => {
        this.saving.set(false);
        this.toast.success('Agent profile updated');
        this.saved.emit(res.data);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.serverError.set(firstApiError(err, 'Could not update the agent profile. Please try again.'));
      },
    });
  }
}
