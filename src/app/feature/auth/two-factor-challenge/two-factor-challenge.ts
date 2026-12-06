import { AfterViewInit, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Second sign-in step for accounts with authenticator-app two-factor authentication: shown
 * after the password (or Google) was accepted. The challenge lives in memory only, so a reload
 * goes back to sign-in.
 */
@Component({
  selector: 'app-two-factor-challenge',
  imports: [FormsModule, RouterLink],
  template: `
<main class="relative overflow-hidden min-h-svh flex items-center justify-center bg-[#fdf3ea] dark:bg-[#0a0a0a] px-4 py-10">
  <!-- Background illustration: portrait image on phones and tablets, landscape on desktop.
       Lightly blurred so it stays in the background; scaled up a touch so the blur has no soft edges. -->
  <div class="absolute inset-0 bg-cover bg-center bg-no-repeat blur-[1px] scale-105 lg:hidden" aria-hidden="true"
       style="background-image: url('assets/landingpage_images/two-factor-bg-mobile.webp');"></div>
  <div class="absolute inset-0 bg-cover bg-center bg-no-repeat blur-[1px] scale-105 hidden lg:block" aria-hidden="true"
       style="background-image: url('assets/landingpage_images/two-factor-bg-desktop.webp');"></div>
  <!-- Dark mode only: dims the light illustration so the card stands out -->
  <div class="absolute inset-0 hidden dark:block bg-black/60" aria-hidden="true"></div>

  <div class="relative w-full max-w-md bg-white/95 dark:bg-[#111]/95 backdrop-blur-sm rounded-2xl shadow-2xl p-6 sm:p-10">
    <h1 class="text-3xl font-lobster font-bold text-[#FF7800] mb-2">Pilika Pilika</h1>
    <div class="flex items-center gap-3 mt-4">
      <div class="w-11 h-11 shrink-0 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center">
        <i class="fa-solid text-[#FF7800]" [class.fa-mobile-screen-button]="!useRecovery()" [class.fa-key]="useRecovery()" aria-hidden="true"></i>
      </div>
      <h2 class="text-xl font-semibold text-gray-900 dark:text-white">Two-factor authentication</h2>
    </div>
    <p class="mt-3 text-sm text-gray-600 dark:text-gray-400">
      @if (useRecovery()) {
        Enter one of the recovery codes you saved when you turned on two-factor authentication. Each code works once.
      } @else {
        Open your authenticator app and enter the 6-digit code for Pilikapilika.
      }
    </p>

    <form (ngSubmit)="submit()" class="mt-6" novalidate>
      @if (useRecovery()) {
        <label for="tf-recovery" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Recovery code</label>
        <input #codeInput id="tf-recovery" name="recovery" [(ngModel)]="recoveryCode" autocomplete="off" autocapitalize="off" spellcheck="false"
               placeholder="xxxxx-xxxxx" maxlength="30"
               class="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-[#0a0a0a] dark:text-white font-mono text-lg tracking-wider outline-none focus:ring-2 focus:ring-[#FF7800]" />
      } @else {
        <label for="tf-code" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">6-digit code</label>
        <input #codeInput id="tf-code" name="code" [(ngModel)]="code" (ngModelChange)="onCodeChange($event)"
               inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="123456"
               class="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-[#0a0a0a] dark:text-white font-mono text-2xl tracking-[0.5em] text-center outline-none focus:ring-2 focus:ring-[#FF7800]" />
      }
      @if (error()) {
        <p role="alert" class="mt-2 text-sm text-red-600 dark:text-red-400">{{ error() }}</p>
      }

      <button type="submit" [disabled]="loading() || !canSubmit()"
              class="w-full mt-6 py-3 bg-[#FF7800] text-white font-semibold rounded-full hover:bg-orange-600 transition disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2">
        @if (loading()) { <i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> }
        {{ loading() ? 'Checking...' : 'Verify and sign in' }}
      </button>
    </form>

    <button type="button" (click)="toggleRecovery()" class="mt-4 w-full text-sm text-[#FF7800] hover:underline">
      {{ useRecovery() ? 'Use the code from my authenticator app' : "Can't use your phone? Use a recovery code" }}
    </button>
    <p class="text-center mt-4 text-sm text-gray-600 dark:text-gray-400">
      <a routerLink="/sign-in" (click)="cancel()" class="text-[#FF7800] underline font-medium">Back to sign in</a>
    </p>
  </div>
</main>
  `,
})
export class TwoFactorChallenge implements AfterViewInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  readonly useRecovery = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  code = '';
  recoveryCode = '';

  constructor() {
    if (!this.auth.hasTwoFactorChallenge()) {
      // Opened directly or after a reload: the sign-in has to start again.
      this.router.navigate(['/sign-in'], { replaceUrl: true });
    }
  }

  ngAfterViewInit(): void {
    this.codeInput()?.nativeElement.focus();
  }

  canSubmit(): boolean {
    return this.useRecovery() ? this.recoveryCode.trim().length >= 6 : /^\d{6}$/.test(this.code);
  }

  /** Digits only; submits by itself once all 6 digits are in. */
  onCodeChange(value: string): void {
    const digits = (value || '').replace(/\D/g, '').slice(0, 6);
    if (digits !== value) {
      this.code = digits;
      const input = this.codeInput()?.nativeElement;
      if (input) input.value = digits;
    }
    this.error.set('');
    if (digits.length === 6) this.submit();
  }

  toggleRecovery(): void {
    this.useRecovery.update(value => !value);
    this.error.set('');
    setTimeout(() => this.codeInput()?.nativeElement.focus());
  }

  submit(): void {
    if (this.loading() || !this.canSubmit()) return;
    this.loading.set(true);
    this.error.set('');
    const proof = this.useRecovery() ? { recovery_code: this.recoveryCode.trim() } : { code: this.code };
    this.auth.completeTwoFactorLogin(proof).subscribe({
      next: response => {
        this.loading.set(false);
        this.toast.success('Welcome back! Login successful.');
        this.router.navigateByUrl(this.auth.postLoginUrl(response.data));
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        const errors = err.error?.errors ?? {};
        if (errors.challenge) {
          // Expired or too many wrong codes: start again from the password.
          this.toast.error(errors.challenge[0]);
          this.auth.clearTwoFactorChallenge();
          this.router.navigate(['/sign-in'], { replaceUrl: true });
          return;
        }
        this.error.set(errors.code?.[0] || errors.recovery_code?.[0] || (err.status === 0
          ? 'Cannot connect to the server. Check your internet connection.'
          : 'That code did not work. Please try again.'));
        this.code = '';
        this.codeInput()?.nativeElement.select();
      },
    });
  }

  cancel(): void {
    this.auth.clearTwoFactorChallenge();
  }
}
