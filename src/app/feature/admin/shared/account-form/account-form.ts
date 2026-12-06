import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminService, AdminUserUpdate } from '../../../../core/services/admin.service';
import { ToastService } from '../../../../core/services/toast.service';
import { User } from '../../../../core/interfaces/auth.interface';
import { AGENT_PHONE_PATTERN } from '../../../../shared/agent-profile/agent-profile-fields';

type AccountField = 'firstname' | 'lastname' | 'gender' | 'phone' | 'region' | 'district' | 'ward' | 'role';

/** Labels for every role, used for display. */
export const ROLE_OPTIONS = [
  { value: 'Buyer', label: 'Customer' },
  { value: 'Seller', label: 'Agent' },
  { value: 'Admin', label: 'Admin' },
  { value: 'Owner', label: 'Owner' },
];

/**
 * The only roles an admin can give an account. Nobody can be promoted to Admin or Owner
 * from the panel, and the API enforces the same rule.
 */
export const ASSIGNABLE_ROLE_OPTIONS = ROLE_OPTIONS.filter(option => option.value === 'Buyer' || option.value === 'Seller');

/**
 * Edits a user's account details with the same fields as the user's own
 * Manage Account page (email stays fixed), plus optionally Customer/Agent.
 */
@Component({
  selector: 'app-admin-account-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './account-form.html',
})
export class AdminAccountForm implements OnInit {
  @Input({ required: true }) user!: User;
  /** The Agents tab hides the account type entirely. */
  @Input() allowRoleChange = true;
  @Output() saved = new EventEmitter<User>();
  @Output() cancelled = new EventEmitter<void>();

  private fb = inject(FormBuilder);
  private adminService = inject(AdminService);
  private toast = inject(ToastService);

  saving = signal(false);
  serverError = signal('');
  genderOptions = ['Male', 'Female', 'Other'];
  roleOptions = ASSIGNABLE_ROLE_OPTIONS;

  form = this.fb.nonNullable.group({
    firstname: ['', [Validators.required, Validators.maxLength(255)]],
    lastname: ['', [Validators.required, Validators.maxLength(255)]],
    gender: [''],
    phone: ['', [Validators.pattern(AGENT_PHONE_PATTERN), Validators.maxLength(20)]],
    region: ['', Validators.maxLength(255)],
    district: ['', Validators.maxLength(255)],
    ward: ['', Validators.maxLength(255)],
    role: ['Buyer'],
  });

  ngOnInit(): void {
    this.form.reset({
      firstname: this.user.firstname || '',
      lastname: this.user.lastname || '',
      gender: this.user.gender || '',
      phone: this.user.phone || '',
      region: this.user.region || '',
      district: this.user.district || '',
      ward: this.user.ward || '',
      role: this.user.role || 'Buyer',
    });
  }

  /** Only customers and agents can be switched (between each other); admin accounts keep their role. */
  get canChangeRole(): boolean {
    return this.allowRoleChange && ASSIGNABLE_ROLE_OPTIONS.some(option => option.value === this.user.role);
  }

  get currentRoleLabel(): string {
    return ROLE_OPTIONS.find(option => option.value === this.user.role)?.label || this.user.role || '-';
  }

  get roleChanged(): boolean {
    return this.canChangeRole && this.form.controls.role.value !== this.user.role;
  }

  showError(field: AccountField): boolean {
    const control = this.form.controls[field];
    return control.invalid && control.touched;
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const blankToNull = (text: string) => text.trim() || null;
    const payload: Partial<AdminUserUpdate> = {
      firstname: value.firstname.trim(),
      lastname: value.lastname.trim(),
      gender: value.gender || null,
      phone: blankToNull(value.phone),
      region: blankToNull(value.region),
      district: blankToNull(value.district),
      ward: blankToNull(value.ward),
    };
    // Send the role only when it really changes, so saving never touches it otherwise.
    if (this.roleChanged) payload.role = value.role;

    this.saving.set(true);
    this.serverError.set('');
    this.adminService.updateUser(this.user.id, payload).subscribe({
      next: res => {
        this.saving.set(false);
        this.toast.success('Account details updated');
        this.saved.emit(res.data);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.serverError.set(firstApiError(err, 'Could not update the account. Please try again.'));
      },
    });
  }
}

/** The first validation message from a Laravel error response, or the general message. */
export function firstApiError(err: HttpErrorResponse, fallback: string): string {
  const errors = err?.error?.errors as Record<string, string[]> | undefined;
  const first = errors ? Object.values(errors).flat()[0] : '';
  return first || err?.error?.message || fallback;
}
