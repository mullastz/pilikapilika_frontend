import { AgentShare } from '../../shared/components/agent-share/agent-share';
import { Component, OnInit, ChangeDetectorRef, ElementRef, ViewChild } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Observable, finalize, switchMap, tap, throwError } from 'rxjs';
import { AgentService } from '../../core/services/agent.service';
import { AuthService } from '../../core/services/auth.service';
import { UserService } from '../../core/services/user.service';
import { Agent, AgentProfileResponse, User, UpdateAgentProfileRequest } from '../../core/interfaces/auth.interface';
import { ToastService } from '../../core/services/toast.service';
import { Address } from '../../core/services/address.service';
import { AgentAddresses } from './agent-addresses/agent-addresses';
import {
  AGENT_CONTACT_ERRORS, AGENT_CURRENCIES, AGENT_PHONE_PATTERN as PHONE_PATTERN, AGENT_SPECIALIZATIONS,
  AGENT_TRANSPORT_OPTIONS, AgentContactField, FACEBOOK_URL, INSTAGRAM_URL, formatWithCommas,
  normalizeSocialLink, socialLinkValidator,
} from '../../shared/agent-profile/agent-profile-fields';

export { normalizeSocialLink };

/** Same keys as the API's verification requirements (User::VERIFICATION_REQUIREMENTS). */
type VerificationStepKey = 'base_price' | 'avg_delivery_time' | 'specializations' | 'transport_methods' | 'local_address' | 'abroad_address';
interface VerificationStep { key: VerificationStepKey; short: string; label: string; hint: string; done: boolean; }

/** "a base delivery price, at least one specialization and an abroad address" */
function describeSteps(steps: VerificationStep[]): string {
  const names = steps.map(step => step.short);
  const last = names.pop() ?? '';
  return names.length ? `${names.join(', ')} and ${last}` : last;
}

@Component({
  selector: 'app-agent-details',
  imports: [CommonModule, ReactiveFormsModule, RouterModule, AgentAddresses, AgentShare],
  templateUrl: './agent-details.html',
  styleUrl: './agent-details.css',
})
export class AgentDetails implements OnInit {
  agentForm: FormGroup;
  agent: Agent | null = null;
  user: User | null = null;
  isLoading = false;
  isSaving = false;
  isRequestingVerification = false;
  isCancellingVerification = false;
  verificationRequested = false;
  verificationPending = false;
  verificationCancelled = false;

  hasRequiredAddresses = false;
  hasLocalAddress = false;
  hasAbroadAddress = false;
  /** False until the address list has loaded, so steps are not shown as missing too early. */
  addressesLoaded = false;
  /** Set once the agent tries to save or request: shows "required" messages under empty choices. */
  profileSubmitted = false;

  @ViewChild(AgentAddresses) private addressesSection?: AgentAddresses;
  @ViewChild('basePriceInput') private basePriceInput?: ElementRef<HTMLInputElement>;
  @ViewChild('avgDeliveryInput') private avgDeliveryInput?: ElementRef<HTMLInputElement>;
  @ViewChild('specializationsSection') private specializationsSection?: ElementRef<HTMLElement>;
  @ViewChild('transportSection') private transportSection?: ElementRef<HTMLElement>;

  onAddressesChanged(addresses: Address[]): void {
    this.hasLocalAddress = addresses.some(a => a.address_type === 'local');
    this.hasAbroadAddress = addresses.some(a => a.address_type === 'abroad');
    this.hasRequiredAddresses = this.hasLocalAddress && this.hasAbroadAddress;
    this.addressesLoaded = true;
    this.refreshProfileCompletion();
  }

  /**
   * Everything an admin checks before verifying an agent (the same rules as the API), using
   * what is on screen now: Request Verification saves the form before sending the request.
   */
  get verificationSteps(): VerificationStep[] {
    const value = this.agentForm.getRawValue();
    return [
      { key: 'base_price', short: 'a base delivery price', label: 'Set your base delivery price', hint: 'The starting price customers see on your profile.', done: value.base_price !== null && value.base_price !== '' },
      { key: 'avg_delivery_time', short: 'an average delivery time', label: 'Add your average delivery time', hint: 'How long a delivery usually takes, for example 7-10 days.', done: !!String(value.avg_delivery_time ?? '').trim() },
      { key: 'specializations', short: 'at least one specialization', label: 'Choose at least one specialization', hint: 'The kinds of goods you handle.', done: this.selectedSpecializations.length > 0 },
      { key: 'transport_methods', short: 'at least one transport method', label: 'Choose at least one transport method', hint: 'How you ship goods to Tanzania.', done: this.selectedTransport.length > 0 },
      { key: 'local_address', short: 'a local address', label: 'Add a Local Address (in Tanzania)', hint: 'Where your customers collect or receive their parcels.', done: this.hasLocalAddress },
      { key: 'abroad_address', short: 'an abroad address', label: 'Add an Abroad Address', hint: "Where customers' goods are received before shipping to Tanzania.", done: this.hasAbroadAddress },
    ];
  }

  get missingVerificationSteps(): VerificationStep[] {
    return this.verificationSteps.filter(step => !step.done);
  }

  /** Take the agent to the field that completes a step. */
  fixVerificationStep(key: VerificationStepKey): void {
    switch (key) {
      case 'base_price':
      case 'avg_delivery_time':
        this.agentForm.get(key)?.markAsTouched();
        this.cdr.detectChanges();
        this.focusElement(key === 'base_price' ? this.basePriceInput : this.avgDeliveryInput);
        return;
      case 'specializations':
        this.focusSection(this.specializationsSection);
        return;
      case 'transport_methods':
        this.focusSection(this.transportSection);
        return;
      case 'local_address':
      case 'abroad_address':
        if (!this.selectedTransport.length) {
          // Addresses are tied to a transport method, so that has to be chosen first.
          this.toastService.info('Choose at least one transport method first, then add the address.');
          this.focusSection(this.transportSection);
          return;
        }
        this.addressesSection?.showAddAddressForm(key === 'local_address' ? 'local' : 'abroad');
        return;
    }
  }

  private focusElement(element?: ElementRef<HTMLElement>): void {
    element?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element?.nativeElement.focus({ preventScroll: true });
  }

  /** Scroll to a group of checkboxes and focus the first one. */
  private focusSection(section?: ElementRef<HTMLElement>): void {
    section?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    section?.nativeElement.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus({ preventScroll: true });
  }

  /** Tell the agent what is missing and take them to the first one. Returns false when something is missing. */
  private guideToMissingSteps(action: string, missing = this.missingVerificationSteps): boolean {
    if (!missing.length) return true;
    this.profileSubmitted = true;
    this.toastService.error(`${action}, add ${describeSteps(missing)}. We've taken you to the first one.`);
    this.fixVerificationStep(missing[0].key);
    return false;
  }

  /** Field errors (e.g. an invalid phone number) block saving: show them and stop. */
  private profileFormIsValid(): boolean {
    if (this.agentForm.valid) return true;
    this.agentForm.markAllAsTouched();
    this.toastService.error('Please fix the highlighted fields in your profile.');
    this.cdr.detectChanges();
    return false;
  }

  selectedSpecializations: string[] = [];
  selectedTransport: string[] = [];

  /** Raw numeric strings kept in sync with the formatted inputs */
  basePriceRaw = '';

  currencies = AGENT_CURRENCIES;
  specializationOptions = AGENT_SPECIALIZATIONS;
  transportOptions = AGENT_TRANSPORT_OPTIONS;

  constructor(
    private location: Location,
    private fb: FormBuilder,
    private authService: AuthService,
    private agentService: AgentService,
    private userService: UserService,
    private cdr: ChangeDetectorRef,
    private toastService: ToastService,
    private route: ActivatedRoute,
  ) {
    this.agentForm = this.fb.group({
      availability_status: ['available'],
      base_price:           [null, [Validators.required, Validators.min(0)]],
      currency:             ['TZS'],
      avg_delivery_time:    ['',   [Validators.required, Validators.maxLength(50)]],
      bio:                  ['',   Validators.maxLength(1000)],
      contact_phone:        ['',   Validators.pattern(PHONE_PATTERN)],
      whatsapp:             ['',   Validators.pattern(PHONE_PATTERN)],
      instagram:            ['',   socialLinkValidator('instagram.com', INSTAGRAM_URL)],
      facebook:             ['',   socialLinkValidator('facebook.com', FACEBOOK_URL)],
      id_number:            ['',   Validators.maxLength(50)],
    });
  }

  /** Shows the contact-field error under an input once it has been touched. */
  contactError(field: AgentContactField): string {
    const control = this.agentForm.get(field);
    if (!control?.invalid || !control.touched) return '';
    return AGENT_CONTACT_ERRORS[field];
  }

  ngOnInit(): void {
    this.loadAgentProfile();
  }

  // ── Formatting helpers ──────────────────────────────────────────

  formatWithCommas(value: string | number | null | undefined): string {
    return formatWithCommas(value);
  }

  onBasePriceInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const raw = input.value.replace(/[^0-9]/g, '');
    this.basePriceRaw = raw;
    this.agentForm.get('base_price')?.setValue(raw ? parseFloat(raw) : null, { emitEvent: false });
    input.value = this.formatWithCommas(raw);
    this.cdr.detectChanges();
  }


  // ── Data loading ────────────────────────────────────────────────

  loadAgentProfile(): void {
    this.isLoading = true;
    this.user = this.authService.getUser() as User | null;

    const routeId = this.route.snapshot.paramMap.get('id');
    const userId = routeId ? parseInt(routeId, 10) : this.user?.id;

    if (!userId) {
      this.isLoading = false;
      this.cdr.detectChanges();
      return;
    }

    this.agentService.getAgentProfile(userId).subscribe({
      next: (agent: Agent) => {
        this.agent = agent;
        this.populateForm(agent);
        const hasRequested = !!agent.agent_verification_requested_at;
        const isVerified  = !!agent.agent_verified_at || agent.is_agent_verified;
        this.verificationPending   = hasRequested && !isVerified;
        this.verificationRequested = hasRequested && !isVerified;
        this.verificationCancelled = false;
        this.isLoading = false;
        this.cdr.markForCheck();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoading = false;
        this.cdr.detectChanges();
      },
    });
  }

  /** Saves the profile on screen first, so the request is checked against what the agent filled in. */
  requestVerification(): void {
    if (this.isRequestingVerification || this.isSaving) return;
    if (!this.addressesLoaded) {
      this.toastService.info('Your addresses are still loading. Please try again in a moment.');
      return;
    }
    if (!this.guideToMissingSteps('Before requesting verification')) return;
    if (!this.profileFormIsValid()) return;

    this.isRequestingVerification = true;
    this.cdr.detectChanges();

    this.saveProfile().pipe(
      switchMap(() => this.agentService.requestVerification()),
      finalize(() => {
        this.isRequestingVerification = false;
        this.cdr.detectChanges();
      }),
    ).subscribe({
      next: () => {
        this.toastService.success('Profile saved and verification requested! An admin will review your profile.');
        this.loadAgentProfile();
      },
      error: (err) => {
        // The server found something missing (e.g. an address deleted in another tab): take them to it.
        const keys: string[] = Array.isArray(err.error?.errors?.requirements) ? err.error.errors.requirements : [];
        const steps = this.verificationSteps.filter(step => keys.includes(step.key));
        if (steps.length) {
          this.guideToMissingSteps('Before requesting verification', steps);
        } else {
          this.toastService.error(err.error?.message || 'Failed to submit verification request. Please try again.');
        }
      },
    });
  }

  cancelVerification(): void {
    this.isCancellingVerification = true;
    this.cdr.detectChanges();

    this.agentService.cancelVerification().subscribe({
      next: () => {
        this.isCancellingVerification = false;
        this.toastService.success('Verification request cancelled successfully.');
        this.loadAgentProfile();
      },
      error: (err) => {
        this.isCancellingVerification = false;
        this.toastService.error(err.error?.message || 'Failed to cancel verification request. Please try again.');
        this.cdr.detectChanges();
      },
    });
  }

  populateForm(agent: any): void {
    const basePriceVal = agent.base_price ?? null;

    // Keep raw strings in sync so the formatted inputs display correctly
    this.basePriceRaw = basePriceVal !== null ? String(basePriceVal).replace(/,/g, '') : '';

    this.agentForm.patchValue({
      availability_status: agent.availability_status || 'available',
      base_price: basePriceVal,
      currency: agent.currency || 'TZS',
      avg_delivery_time: agent.avg_delivery_time || '',
      bio: agent.bio || '',
      contact_phone: agent.contact_phone || '',
      whatsapp: agent.whatsapp || '',
      instagram: agent.instagram || '',
      facebook: agent.facebook || '',
      id_number: agent.id_number || '',
    });

    this.selectedSpecializations = agent.specializations   || [];
    this.selectedTransport       = [...(agent.transport_methods || [])];
  }

  onSubmit(): void {
    if (this.isSaving || this.isRequestingVerification) return;
    if (!this.guideToMissingSteps('Before saving your agent profile')) return;
    if (!this.profileFormIsValid()) return;

    this.isSaving = true;
    this.saveProfile().pipe(
      finalize(() => {
        this.isSaving = false;
        this.cdr.detectChanges();
      }),
    ).subscribe({
      next: () => this.toastService.success('Agent profile updated successfully!'),
      error: (err: any) => this.toastService.error(err.error?.message || 'Failed to update agent profile. Please try again.'),
    });
  }

  /** Saves the form and the selected options; used by Save Changes and Request Verification. */
  private saveProfile(): Observable<AgentProfileResponse> {
    const userId = this.user?.id;
    if (!userId) return throwError(() => ({ error: { message: 'User ID not found' } }));

    const formValue = this.agentForm.getRawValue();
    const agentUpdateData: UpdateAgentProfileRequest = {
      availability_status: formValue.availability_status,
      base_price: formValue.base_price,
      currency: formValue.currency,
      avg_delivery_time: formValue.avg_delivery_time?.trim() || null,
      bio: formValue.bio || null,
      contact_phone: formValue.contact_phone?.trim() || null,
      whatsapp: formValue.whatsapp?.trim() || null,
      instagram: normalizeSocialLink(formValue.instagram, 'instagram.com'),
      facebook: normalizeSocialLink(formValue.facebook, 'facebook.com'),
      id_number: formValue.id_number || null,
      specializations: this.selectedSpecializations,
      transport_methods: this.selectedTransport,
    };

    return this.agentService.updateAgentProfile(userId, agentUpdateData).pipe(
      tap((response: AgentProfileResponse) => {
        this.agent = response.data;
        this.user  = response.data;
        this.populateForm(response.data);
        this.refreshProfileCompletion();
      }),
    );
  }

  goBack(): void { this.location.back(); }

  /**
   * Refresh the profile completion status from the backend
   */
  refreshProfileCompletion(): void {
    this.userService.getProfile().subscribe({
      next: (response: any) => {
        if (response.profile) {
          if (response.profile.is_complete) {
            this.authService.setProfileComplete();
          } else {
            localStorage.setItem('profile_completion', JSON.stringify({
              is_complete: false,
              missing_fields: response.profile.missing_fields || []
            }));
          }
        }
      },
      error: (err) => {
      }
    });
  }

  isSpecializationSelected(spec: string): boolean {
    return this.selectedSpecializations.includes(spec);
  }

  toggleSpecialization(spec: string): void {
    const i = this.selectedSpecializations.indexOf(spec);
    i > -1 ? this.selectedSpecializations.splice(i, 1) : this.selectedSpecializations.push(spec);
  }

  isTransportSelected(v: string): boolean { return this.selectedTransport.includes(v); }

  toggleTransport(v: string): void {
    const i = this.selectedTransport.indexOf(v);
    i > -1 ? this.selectedTransport.splice(i, 1) : this.selectedTransport.push(v);
  }

  get basePrice() { return this.agentForm.get('base_price'); }
}
