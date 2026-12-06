import { Injectable, NgZone, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';
import { GoogleLoginResponse, LoginResponse } from '../interfaces/auth.interface';

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: 'popup' | 'redirect';
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

export type GoogleButtonText = 'signin_with' | 'signup_with' | 'continue_with';

export interface PendingGoogleSignup {
  idToken: string;
  email: string;
  firstname: string | null;
  lastname: string | null;
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

/**
 * Google Identity Services ("Sign in with Google") integration.
 *
 * Google returns a signed ID token to the browser; it is sent to the API
 * (POST /auth/google), which verifies it and returns the normal login response.
 * A single global callback handles every rendered button, so a page may show
 * several buttons (e.g. mobile + desktop layouts) without double sign-ins.
 */
@Injectable({ providedIn: 'root' })
export class GoogleIdentityService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  private loader: Promise<GoogleAccountsId> | null = null;
  // Kept in memory only (never localStorage): the ID token is a short-lived credential.
  private pending: PendingGoogleSignup | null = null;

  readonly busy = signal(false);

  get enabled(): boolean {
    return this.isBrowser && !!environment.googleClientId;
  }

  async renderButton(container: HTMLElement, text: GoogleButtonText): Promise<void> {
    if (!this.enabled) return;
    const gis = await this.load();
    // Google's button is at most 400px wide; fill the form column up to that.
    const width = Math.max(200, Math.min(container.clientWidth || 320, 400));
    gis.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text,
      logo_alignment: 'center',
      width,
    });
  }

  /** New Google user waiting on the "choose your role" screen, if any. */
  getPendingSignup(): PendingGoogleSignup | null {
    return this.pending;
  }

  clearPendingSignup(): void {
    this.pending = null;
  }

  /** Finish creating a new Google account with the chosen role. */
  completeSignup(role: 'Buyer' | 'Seller'): Observable<GoogleLoginResponse> {
    const pending = this.pending;
    if (!pending) {
      return throwError(() => new Error('No pending Google sign-up.'));
    }
    return this.auth.googleLogin(pending.idToken, role).pipe(
      tap(response => {
        if ('token' in response) {
          this.pending = null;
        }
      })
    );
  }

  finishLogin(response: LoginResponse): void {
    this.toast.success('Welcome! You are signed in with Google.');
    this.router.navigateByUrl(this.auth.postLoginUrl(response.data));
  }

  errorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const errors = err.error?.errors as Record<string, unknown> | undefined;
      if (errors) {
        for (const messages of Object.values(errors)) {
          if (Array.isArray(messages) && typeof messages[0] === 'string') {
            return messages[0];
          }
        }
      }
      if (err.status === 0) {
        return 'Cannot connect to server. Please check your internet connection.';
      }
      if (typeof err.error?.message === 'string') {
        return err.error.message;
      }
    }
    return 'Google sign-in failed. Please try again.';
  }

  private handleCredential(idToken: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.auth.googleLogin(idToken).subscribe({
      next: response => {
        this.busy.set(false);
        if ('requires_role' in response) {
          this.pending = { idToken, ...response.data };
          this.router.navigate(['/choose-role']);
          return;
        }
        if ('two_factor_required' in response) {
          this.auth.startTwoFactorChallenge(response.challenge);
          this.router.navigate(['/two-factor']);
          return;
        }
        this.finishLogin(response);
      },
      error: err => {
        this.busy.set(false);
        this.toast.error(this.errorMessage(err));
      },
    });
  }

  private load(): Promise<GoogleAccountsId> {
    if (!this.loader) {
      this.loader = new Promise<GoogleAccountsId>((resolve, reject) => {
        const init = () => {
          const gis = window.google?.accounts?.id;
          if (!gis) {
            this.loader = null;
            reject(new Error('Google Identity Services is unavailable.'));
            return;
          }
          gis.initialize({
            client_id: environment.googleClientId,
            callback: response => this.zone.run(() => this.handleCredential(response.credential)),
            ux_mode: 'popup',
            auto_select: false,
            cancel_on_tap_outside: true,
          });
          resolve(gis);
        };

        if (window.google?.accounts?.id) {
          init();
          return;
        }
        const script = document.createElement('script');
        script.src = GIS_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = init;
        script.onerror = () => {
          this.loader = null;
          script.remove();
          reject(new Error('Failed to load Google sign-in.'));
        };
        document.head.appendChild(script);
      });
    }
    return this.loader;
  }
}
