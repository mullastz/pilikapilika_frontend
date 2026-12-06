import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { QRCodeComponent } from 'angularx-qrcode';
import { TwoFactorProof, TwoFactorService, TwoFactorSetup, TwoFactorStatus } from '../../core/services/two-factor.service';
import { ToastService } from '../../core/services/toast.service';

type View = 'loading' | 'error' | 'off' | 'setup' | 'codes' | 'on';
type ProtectedAction = 'disable' | 'regenerate';

/**
 * Authenticator-app two-factor authentication card (Manage Account and the admin's My Account).
 * Works with any TOTP app: Google/Microsoft Authenticator, Authy, 1Password, Bitwarden, Aegis...
 */
@Component({
  selector: 'app-two-factor-settings',
  imports: [FormsModule, DatePipe, QRCodeComponent],
  templateUrl: './two-factor-settings.html',
})
export class TwoFactorSettings implements OnInit {
  private readonly twoFactor = inject(TwoFactorService);
  private readonly toast = inject(ToastService);

  readonly view = signal<View>('loading');
  readonly status = signal<TwoFactorStatus | null>(null);
  readonly setupData = signal<TwoFactorSetup | null>(null);
  readonly recoveryCodes = signal<string[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  /** Turn off / new recovery codes ask for a current code first. */
  readonly pendingAction = signal<ProtectedAction | null>(null);
  readonly useRecovery = signal(false);
  readonly copied = signal<'secret' | 'codes' | null>(null);

  code = '';
  recoveryCode = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.view.set('loading');
    this.twoFactor.status().subscribe({
      next: status => {
        this.status.set(status);
        this.view.set(status.enabled ? 'on' : 'off');
      },
      error: () => this.view.set('error'),
    });
  }

  /** The secret in groups of four, easier to type into an app by hand. */
  groupedSecret(): string {
    return (this.setupData()?.secret ?? '').replace(/(.{4})/g, '$1 ').trim();
  }

  startSetup(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.twoFactor.setup().subscribe({
      next: data => {
        this.busy.set(false);
        this.setupData.set(data);
        this.code = '';
        this.view.set('setup');
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.toast.error(this.message(err, 'Could not start the setup. Please try again.'));
        if (err.status === 409) this.load();
      },
    });
  }

  cancelSetup(): void {
    this.setupData.set(null);
    this.code = '';
    this.error.set('');
    this.view.set('off');
  }

  confirmSetup(): void {
    const code = this.code.replace(/\D/g, '');
    if (this.busy() || code.length !== 6) {
      this.error.set('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.twoFactor.confirm(code).subscribe({
      next: result => {
        this.busy.set(false);
        this.setupData.set(null);
        this.code = '';
        this.recoveryCodes.set(result.recovery_codes);
        this.status.set({ enabled: true, confirmed_at: new Date().toISOString(), recovery_codes_left: result.recovery_codes.length });
        this.view.set('codes');
        this.toast.success(result.signed_out_devices
          ? `Two-factor authentication is on. You were signed out on ${result.signed_out_devices} other ${result.signed_out_devices === 1 ? 'device' : 'devices'}.`
          : 'Two-factor authentication is on.');
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(this.message(err, 'That code did not work. Please try again.'));
      },
    });
  }

  /** After the codes were saved. */
  doneWithCodes(): void {
    this.recoveryCodes.set([]);
    this.load();
  }

  askForCode(action: ProtectedAction): void {
    this.pendingAction.set(action);
    this.useRecovery.set(false);
    this.code = '';
    this.recoveryCode = '';
    this.error.set('');
  }

  cancelProtectedAction(): void {
    this.pendingAction.set(null);
    this.error.set('');
  }

  runProtectedAction(): void {
    const action = this.pendingAction();
    if (!action || this.busy()) return;
    const proof: TwoFactorProof = this.useRecovery()
      ? { recovery_code: this.recoveryCode.trim() }
      : { code: this.code.replace(/\D/g, '') };
    if (!proof.code && !proof.recovery_code) {
      this.error.set(this.useRecovery() ? 'Enter one of your recovery codes.' : 'Enter the 6-digit code from your authenticator app.');
      return;
    }
    this.busy.set(true);
    this.error.set('');

    if (action === 'disable') {
      this.twoFactor.disable(proof).subscribe({
        next: res => {
          this.busy.set(false);
          this.pendingAction.set(null);
          this.toast.success(res.message || 'Two-factor authentication is off.');
          this.load();
        },
        error: (err: HttpErrorResponse) => this.protectedActionFailed(err),
      });
      return;
    }

    this.twoFactor.regenerateRecoveryCodes(proof).subscribe({
      next: codes => {
        this.busy.set(false);
        this.pendingAction.set(null);
        this.recoveryCodes.set(codes);
        this.view.set('codes');
        this.toast.success('New recovery codes created. The old ones no longer work.');
      },
      error: (err: HttpErrorResponse) => this.protectedActionFailed(err),
    });
  }

  copySecret(): void {
    this.copy(this.setupData()?.secret ?? '', 'secret');
  }

  copyCodes(): void {
    this.copy(this.recoveryCodes().join('\n'), 'codes');
  }

  downloadCodes(): void {
    const text = [
      'Pilikapilika recovery codes',
      'Each code can be used once to sign in if you cannot use your authenticator app.',
      '',
      ...this.recoveryCodes(),
      '',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pilikapilika-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  private copy(text: string, what: 'secret' | 'codes'): void {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(
      () => {
        this.copied.set(what);
        setTimeout(() => this.copied.set(null), 2000);
      },
      () => this.toast.error('Could not copy. Please select and copy it by hand.'),
    );
  }

  private protectedActionFailed(err: HttpErrorResponse): void {
    this.busy.set(false);
    this.error.set(this.message(err, 'That code did not work. Please try again.'));
  }

  private message(err: HttpErrorResponse, fallback: string): string {
    if (err.status === 0) return 'Cannot connect to the server. Check your internet connection.';
    const errors = err.error?.errors as Record<string, string[]> | undefined;
    const first = errors ? Object.values(errors).flat()[0] : undefined;
    return first || err.error?.message || fallback;
  }
}
