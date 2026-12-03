import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AgencyService } from '../../core/services/agency.service';

interface RemovalDetails { staff_name: string; staff_email: string; job_title: string | null; agency_name: string; }

/**
 * Opened from the link in the agency owner's "Confirm staff removal" email.
 * Opening the page changes nothing; the staff member is removed only when the owner presses Confirm.
 */
@Component({
  selector: 'app-staff-removal',
  imports: [RouterLink],
  template: `
<main class="min-h-screen bg-[#f5f5f5] dark:bg-[#0a0a0a] flex items-center justify-center px-4 py-8 sm:py-12 text-gray-900 dark:text-white">
  <div class="w-full max-w-md">
    <header class="text-center mb-8">
      <a routerLink="/" class="inline-block text-3xl font-lobster font-bold text-[#FF7800] mb-6">Pilika Pilika</a>
      <div class="flex items-center justify-center w-16 h-16 rounded-full bg-red-500 text-white mx-auto mb-4">
        <i class="fa-solid fa-user-xmark text-2xl" aria-hidden="true"></i>
      </div>
      <h1 class="text-2xl font-bold">Remove Staff Member</h1>
    </header>

    <section class="bg-white dark:bg-[#1a1a1a] rounded-2xl shadow-lg p-6 sm:p-8" aria-live="polite">
      @if (loading()) {
        <div role="status" class="text-center py-8">
          <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-[#FF7800] mx-auto mb-4" aria-hidden="true"></div>
          <p class="text-gray-600 dark:text-gray-400">Checking your link...</p>
        </div>
      } @else if (done()) {
        <div class="text-center py-4">
          <i class="fa-solid fa-circle-check text-4xl text-green-500 mb-4" aria-hidden="true"></i>
          <p class="font-medium">{{ done() }}</p>
          <a routerLink="/account/team" class="mt-6 inline-flex items-center justify-center gap-2 w-full py-3 rounded-full bg-[#FF7800] hover:bg-orange-600 text-white font-semibold transition">Back to My Team</a>
        </div>
      } @else if (details(); as d) {
        <p class="text-sm text-gray-600 dark:text-gray-400">You asked to remove this person from <strong class="text-gray-900 dark:text-white">{{ d.agency_name }}</strong>:</p>
        <div class="my-5 p-4 bg-gray-100 dark:bg-[#111] rounded-xl">
          <p class="font-semibold wrap-anywhere">{{ d.staff_name }}</p>
          <p class="text-sm text-gray-600 dark:text-gray-400 wrap-anywhere">{{ d.staff_email }}</p>
          @if (d.job_title) { <p class="text-sm text-gray-600 dark:text-gray-400 mt-1 wrap-anywhere">{{ d.job_title }}</p> }
        </div>
        <ul class="text-sm text-gray-600 dark:text-gray-400 space-y-2 mb-6">
          <li><i class="fa-solid fa-lock text-red-500 mr-2" aria-hidden="true"></i>They will be signed out and can no longer work on your shipments.</li>
          <li><i class="fa-solid fa-clock-rotate-left text-orange-500 mr-2" aria-hidden="true"></i>Their past activity stays in your team history for your records.</li>
        </ul>
        @if (error()) { <p role="alert" class="text-sm text-red-600 mb-4">{{ error() }}</p> }
        <button type="button" (click)="confirm()" [disabled]="saving()"
                class="w-full py-3 rounded-full bg-red-500 hover:bg-red-600 text-white font-semibold transition disabled:opacity-60 disabled:cursor-not-allowed">
          {{ saving() ? 'Removing...' : 'Confirm Removal' }}
        </button>
        <a routerLink="/account/team" class="mt-3 block text-center text-sm text-gray-600 dark:text-gray-400 hover:underline">Cancel, keep this staff member</a>
      } @else {
        <div class="text-center py-4">
          <i class="fa-solid fa-link-slash text-4xl text-gray-400 mb-4" aria-hidden="true"></i>
          <p role="alert" class="text-gray-700 dark:text-gray-300">{{ error() }}</p>
          <a routerLink="/account/team" class="mt-6 inline-block text-[#FF7800] font-medium hover:underline">Go to My Team</a>
        </div>
      }
    </section>
  </div>
</main>
  `,
})
export class StaffRemoval implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(AgencyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly details = signal<RemovalDetails | null>(null);
  readonly error = signal('');
  readonly done = signal('');

  private id = '';
  private token = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    if (!this.id || this.token.length !== 64) {
      this.loading.set(false);
      this.error.set('This removal link is incomplete. Open the link from your email again.');
      return;
    }
    this.api.removalDetails(this.id, this.token)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: response => this.details.set(response.data),
        error: (err: HttpErrorResponse) => this.error.set(this.message(err)),
      });
  }

  confirm(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api.confirmRemoval(this.id, this.token)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)))
      .subscribe({
        next: response => this.done.set(response.message),
        error: (err: HttpErrorResponse) => {
          this.error.set(this.message(err));
          if (err.status === 410) this.details.set(null);
        },
      });
  }

  private message(err: HttpErrorResponse): string {
    if (err.status === 0) return 'Cannot connect to server. Please check your internet connection.';
    return err.error?.message || 'This removal link is invalid or has expired. Request a new one from your Team page.';
  }
}
