import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { CustomerInviteDetails, CustomerInviteService, InviteShipment } from '../../core/services/customer-invite.service';
import { getShipmentProgress, getShipmentProgressColor, getShipmentStageLabel } from '../../core/helpers/shipment-progress.helper';
import { transportIcon, transportLabel } from '../../core/utils/transport-methods.util';

/**
 * Opened from the link an agent sends to a customer they generated a QR code for. Anyone with
 * the link can follow the parcel; signing up or signing in from here adds it to that account
 * and makes the customer follow the agent.
 */
@Component({
  selector: 'app-customer-invite',
  imports: [RouterLink],
  template: `
<main class="min-h-screen bg-[#f5f5f5] dark:bg-[#0a0a0a] flex items-start sm:items-center justify-center px-4 py-8 sm:py-12 text-gray-900 dark:text-white">
  <div class="w-full max-w-lg">
    <header class="text-center mb-8">
      <a routerLink="/" class="inline-block text-3xl font-lobster font-bold text-[#FF7800] mb-6">Pilika Pilika</a>
      <div class="flex items-center justify-center w-16 h-16 rounded-full bg-[#FF7800] text-white mx-auto mb-4">
        <i class="fa-solid fa-box-open text-2xl" aria-hidden="true"></i>
      </div>
      <h1 class="text-2xl font-bold">Your parcel</h1>
    </header>

    <section class="bg-white dark:bg-[#1a1a1a] rounded-2xl shadow-lg p-6 sm:p-8" aria-label="Parcel from your agent">
      @if (loading()) {
        <div role="status" class="text-center py-8">
          <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-[#FF7800] mx-auto mb-4" aria-hidden="true"></div>
          <p class="text-gray-600 dark:text-gray-400">Loading your parcel...</p>
        </div>
      } @else if (invite(); as data) {
        <p class="text-sm text-gray-600 dark:text-gray-400 wrap-anywhere">
          Hello <strong class="text-gray-900 dark:text-white">{{ data.customer_name }}</strong>,
          {{ data.agent?.name || 'your agent' }} has registered {{ data.shipments.length === 1 ? 'a parcel' : 'parcels' }} for you.
        </p>

        <ul class="mt-5 space-y-4">
          @for (shipment of data.shipments; track shipment.id) {
            <li class="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="font-semibold wrap-anywhere">{{ shipment.title || 'Parcel' }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400 break-all">{{ shipment.tracking_number }}</p>
                </div>
                @if (shipment.transport_method) {
                  <span class="inline-flex items-center gap-1 shrink-0 rounded-full bg-gray-100 dark:bg-[#222] px-2 py-0.5 text-xs">
                    <i class="{{ transportIcon(shipment.transport_method) }}" aria-hidden="true"></i>{{ transportLabel(shipment.transport_method) }}
                  </span>
                }
              </div>
              <div class="mt-3 flex items-center justify-between text-sm">
                <span class="font-medium">{{ statusLabel(shipment) }}</span>
                <span class="text-gray-500 dark:text-gray-400">{{ progress(shipment) }}%</span>
              </div>
              <div class="mt-1 h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700" role="progressbar"
                   [attr.aria-valuenow]="progress(shipment)" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="'Progress of ' + (shipment.title || 'parcel')">
                <div class="h-2 rounded-full {{ progressColor(shipment) }}" [style.width.%]="progress(shipment)"></div>
              </div>
              @if (shipment.quantity) {
                <p class="mt-2 text-xs text-gray-500 dark:text-gray-400">Quantity: {{ shipment.quantity }}</p>
              }
            </li>
          }
        </ul>

        <div class="mt-6 border-t border-gray-200 dark:border-gray-700 pt-6">
          @if (accepted()) {
            <p class="text-sm text-green-700 dark:text-green-400"><i class="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>This parcel is in your account and you now follow {{ data.agent?.name || 'your agent' }}.</p>
            <a routerLink="/account/shipping" class="mt-4 block w-full rounded-xl bg-orange-500 py-3 text-center font-semibold text-white hover:bg-orange-600 transition">View my shipments</a>
          } @else if (data.accepted) {
            <!-- Usually already added at sign-up: the account that signed up from this link has it. -->
            <p class="text-sm text-gray-600 dark:text-gray-400">This parcel has already been added to an account. Sign in with that account to see it in your shipments.</p>
            @if (signedIn) {
              <a routerLink="/account/shipping" class="mt-4 block w-full rounded-xl bg-orange-500 py-3 text-center font-semibold text-white hover:bg-orange-600 transition">View my shipments</a>
            } @else {
              <button type="button" (click)="signIn()" class="mt-4 w-full rounded-xl bg-orange-500 py-3 font-semibold text-white hover:bg-orange-600 transition">Sign in</button>
            }
          } @else if (signedIn) {
            <p class="text-sm text-gray-600 dark:text-gray-400">Add this parcel to your account to keep tracking it with your other shipments.</p>
            <button type="button" (click)="accept()" [disabled]="accepting()" class="mt-4 w-full rounded-xl bg-orange-500 py-3 font-semibold text-white hover:bg-orange-600 transition disabled:opacity-50">
              {{ accepting() ? 'Adding...' : 'Add to my account' }}
            </button>
          } @else {
            <p class="text-sm text-gray-600 dark:text-gray-400">Create a free account to keep tracking this parcel. It is added to your account automatically, together with {{ data.agent?.name || 'your agent' }}.</p>
            <button type="button" (click)="signUp()" class="mt-4 w-full rounded-xl bg-orange-500 py-3 font-semibold text-white hover:bg-orange-600 transition">Create an account</button>
            <button type="button" (click)="signIn()" class="mt-2 w-full rounded-xl border border-orange-500 py-3 font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition">I already have an account</button>
          }
          @if (acceptError()) {
            <p role="alert" class="mt-3 text-sm text-red-600 dark:text-red-400">{{ acceptError() }}</p>
          }
        </div>
      } @else {
        <div role="alert" class="text-center py-6">
          <i class="fa-solid fa-link-slash text-3xl text-red-500 mb-3" aria-hidden="true"></i>
          <p class="text-gray-700 dark:text-gray-300">{{ error() }}</p>
          <a routerLink="/" class="mt-4 inline-block text-orange-500 underline">Go to Pilikapilika</a>
        </div>
      }
    </section>
  </div>
</main>
  `,
})
export class CustomerInvite implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly invites = inject(CustomerInviteService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly invite = signal<CustomerInviteDetails | null>(null);
  readonly error = signal('This invite link is invalid. Ask your agent to send it again.');
  readonly accepting = signal(false);
  readonly accepted = signal(false);
  readonly acceptError = signal('');
  readonly transportIcon = transportIcon;
  readonly transportLabel = transportLabel;

  private id = '';
  private token = '';

  get signedIn(): boolean {
    return this.auth.isAuthenticated();
  }

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    if (!this.id || this.token.length !== 64) {
      this.loading.set(false);
      return;
    }
    this.invites.details(this.id, this.token).pipe(
      finalize(() => this.loading.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        this.invite.set(response.data);
        if (response.data.accepted) {
          this.invites.clearPending();
          return;
        }
        // Back from signing in or signing up through this page: finish adding the parcel.
        const pending = this.invites.pending();
        if (this.signedIn && pending?.id === this.id) this.accept();
      },
      error: () => this.invite.set(null),
    });
  }

  statusLabel(shipment: InviteShipment): string {
    return getShipmentStageLabel(shipment.status, shipment.transport_method);
  }

  progress(shipment: InviteShipment): number {
    return getShipmentProgress(shipment.status);
  }

  progressColor(shipment: InviteShipment): string {
    return getShipmentProgressColor(shipment.status);
  }

  signUp(): void {
    // Sign-up sends the invite with the registration, so the parcel is added even if the
    // customer verifies their email on another device.
    this.invites.remember({ id: this.id, token: this.token });
    this.auth.rememberReturnUrl(this.router.url);
    this.router.navigate(['/sign-up']);
  }

  signIn(): void {
    this.invites.remember({ id: this.id, token: this.token });
    this.router.navigate(['/sign-in'], { queryParams: { returnUrl: this.router.url } });
  }

  accept(): void {
    if (this.accepting()) return;
    this.accepting.set(true);
    this.acceptError.set('');
    this.invites.accept(this.id, this.token).pipe(
      finalize(() => this.accepting.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.invites.clearPending();
        this.accepted.set(true);
        this.toast.success('The parcel has been added to your account.');
      },
      error: (err: HttpErrorResponse) => {
        this.invites.clearPending();
        this.acceptError.set(err.error?.message || 'The parcel could not be added. Please try again.');
      },
    });
  }
}
