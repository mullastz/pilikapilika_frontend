import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

describe('AuthService during public-page prerendering', () => {
  it('never reads browser credentials while rendering on the server', () => {
    TestBed.configureTestingModule({ providers: [
      { provide: PLATFORM_ID, useValue: 'server' },
      { provide: ApiService, useValue: {} },
    ] });
    const storage = vi.spyOn(Storage.prototype, 'getItem');
    const auth = TestBed.inject(AuthService);
    expect(auth.getToken()).toBeNull();
    expect(auth.getUser()).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(storage).not.toHaveBeenCalled();
    storage.mockRestore();
  });
});

describe('AuthService Google sign-in', () => {
  const user = { uuid: 'u-1', email: 'jane@example.com', is_admin: false, is_agency_staff: false };
  let post: ReturnType<typeof vi.fn>;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    post = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: ApiService, useValue: { post } },
    ] });
    auth = TestBed.inject(AuthService);
  });

  it('stores the session exactly like password login when a token is returned', () => {
    post.mockReturnValue(of({ token: 'tok', token_type: 'Bearer', data: user, profile: { is_complete: false, missing_fields: ['phone'] } }));
    auth.googleLogin('id-token').subscribe();
    expect(post).toHaveBeenCalledWith('auth/google', { id_token: 'id-token' });
    expect(auth.getToken()).toBe('tok');
    expect(auth.getUser()?.uuid).toBe('u-1');
    expect(auth.needsProfileCompletion()).toBe(true);
  });

  it('stores nothing when a new user still has to choose a role', () => {
    post.mockReturnValue(of({ requires_role: true, message: '', data: { email: 'jane@example.com', firstname: 'Jane', lastname: null } }));
    auth.googleLogin('id-token').subscribe();
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getUser()).toBeNull();
  });

  it('sends the chosen role when completing sign-up', () => {
    post.mockReturnValue(of({ requires_role: true, message: '', data: { email: '', firstname: null, lastname: null } }));
    auth.googleLogin('id-token', 'Seller').subscribe();
    expect(post).toHaveBeenCalledWith('auth/google', { id_token: 'id-token', role: 'Seller' });
  });

  it('routes users after login the same way the sign-in page does', () => {
    auth.rememberReturnUrl('/messages');
    expect(auth.postLoginUrl(user as never)).toBe('/messages');
    expect(auth.postLoginUrl(user as never)).toBe('/home');
    auth.rememberReturnUrl('/messages');
    expect(auth.postLoginUrl({ ...user, is_agency_staff: true } as never)).toBe('/staff/tasks');
    expect(auth.postLoginUrl(null)).toBe('/home'); // staff path consumed the return URL
    expect(auth.postLoginUrl({ ...user, is_admin: true } as never)).toBe('/admin/dashboard');
  });
});
