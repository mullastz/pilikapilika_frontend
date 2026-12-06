import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';

export interface TwoFactorStatus {
  enabled: boolean;
  confirmed_at: string | null;
  recovery_codes_left: number;
}

export interface TwoFactorSetup {
  secret: string;
  /** otpauth:// link encoded in the QR code; any authenticator app can read it. */
  otpauth_url: string;
}

/** A current app code, or a recovery code when the phone is not at hand. */
export interface TwoFactorProof {
  code?: string;
  recovery_code?: string;
}

/** Authenticator-app two-factor authentication settings for the signed-in user. */
@Injectable({ providedIn: 'root' })
export class TwoFactorService {
  private readonly api = inject(ApiService);

  status(): Observable<TwoFactorStatus> {
    return this.api.get<{ data: TwoFactorStatus }>('me/two-factor').pipe(map(res => res.data));
  }

  /** Starts setup: a new secret, not active until confirmed. */
  setup(): Observable<TwoFactorSetup> {
    return this.api.post<{ data: TwoFactorSetup }>('me/two-factor/setup', {}).pipe(map(res => res.data));
  }

  /** Turns 2FA on; returns the recovery codes (shown once). Other devices are signed out. */
  confirm(code: string): Observable<{ recovery_codes: string[]; signed_out_devices: number }> {
    return this.api.post<{ data: { recovery_codes: string[]; signed_out_devices: number } }>('me/two-factor/confirm', { code })
      .pipe(map(res => res.data));
  }

  regenerateRecoveryCodes(proof: TwoFactorProof): Observable<string[]> {
    return this.api.post<{ data: { recovery_codes: string[] } }>('me/two-factor/recovery-codes', proof)
      .pipe(map(res => res.data.recovery_codes));
  }

  disable(proof: TwoFactorProof): Observable<{ message: string }> {
    return this.api.post<{ message: string }>('me/two-factor/disable', proof);
  }

  /** Admin: turn 2FA off for a customer or agent who lost their device. */
  adminReset(userId: number): Observable<{ message: string }> {
    return this.api.post<{ message: string }>(`admin/users/${userId}/two-factor/reset`, {});
  }
}
