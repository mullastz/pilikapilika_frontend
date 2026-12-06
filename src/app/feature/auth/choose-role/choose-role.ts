import { Component, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { GoogleIdentityService, PendingGoogleSignup } from '../../../core/services/google-identity.service';
import { CustomerInviteService } from '../../../core/services/customer-invite.service';
import { ToastService } from '../../../core/services/toast.service';

type Role = 'Buyer' | 'Seller';

/**
 * Shown once, after a brand-new user signs in with Google: they choose whether
 * they are a Client (Buyer) or an Agent (Seller) before the account is created.
 */
@Component({
  selector: 'app-choose-role',
  imports: [NgClass, RouterLink],
  templateUrl: './choose-role.html',
})
export class ChooseRole {
  private readonly google = inject(GoogleIdentityService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly pending: PendingGoogleSignup | null = this.google.getPendingSignup();
  /** Came from an agent's parcel invite: the parcel belongs in a Client account. */
  readonly fromParcelInvite = inject(CustomerInviteService).pending() !== null;
  readonly role = signal<Role | null>(this.fromParcelInvite ? 'Buyer' : null);
  readonly isLoading = signal(false);

  readonly options: { value: Role; label: string; icon: string; description: string }[] = [
    { value: 'Buyer', label: 'Client', icon: 'fa-box', description: 'Find agents, book and track shipments.' },
    { value: 'Seller', label: 'Agent', icon: 'fa-truck-fast', description: 'Offer logistics services and manage deliveries.' },
  ];

  constructor() {
    if (!this.pending) {
      // Opened directly or after a page reload: the Google token is gone, start over.
      this.router.navigate(['/sign-in']);
    }
  }

  submit(): void {
    const role = this.role();
    if (!role || !this.pending || this.isLoading()) return;

    this.isLoading.set(true);
    this.google.completeSignup(role).subscribe({
      next: response => {
        this.isLoading.set(false);
        if ('token' in response) {
          this.google.finishLogin(response);
        }
      },
      error: err => {
        this.isLoading.set(false);
        this.toast.error(this.google.errorMessage(err));
        // Google tokens expire after about an hour; a fresh sign-in fixes most failures.
        this.google.clearPendingSignup();
        this.router.navigate(['/sign-in']);
      },
    });
  }

  cancel(): void {
    this.google.clearPendingSignup();
  }
}
