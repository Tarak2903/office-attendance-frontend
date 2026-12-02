import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AMPLIFY_AUTH } from '../core/amplify-auth';
import { AuthService } from '../core/auth.service';
import { AttendanceApi, ManagedUser } from '../core/attendance-api';
import { ConfigService } from '../core/config.service';
import { TEST_CONFIG, fakeAmplify, session } from '../testing';
import { AdminUsers, statusLabel, validateNewUser } from './admin-users';

const BOSS: ManagedUser = {
  username: 'boss', email: 'boss@x.io', status: 'CONFIRMED', enabled: true, isAdmin: true, createdAt: null,
};
const ALICE: ManagedUser = { ...BOSS, username: 'alice', email: 'alice@x.io', isAdmin: false };
const BOB: ManagedUser = { ...ALICE, username: 'bob', email: 'bob@x.io', status: 'FORCE_CHANGE_PASSWORD' };

describe('helpers', () => {
  it('labels statuses', () => {
    expect(statusLabel(BOB)).toBe('Invited');
    expect(statusLabel(ALICE)).toBe('Active');
    expect(statusLabel({ status: 'CONFIRMED', enabled: false })).toBe('Disabled');
    expect(statusLabel({ status: 'ARCHIVED', enabled: true })).toBe('ARCHIVED');
  });

  it('validates the invite form', () => {
    expect(validateNewUser('bob', 'bob@x.io')).toBe('');
    expect(validateNewUser('b', 'bob@x.io')).toContain('User ID');
    expect(validateNewUser('bob smith', 'bob@x.io')).toContain('User ID');
    expect(validateNewUser('bob', 'nope')).toContain('email');
  });
});

describe('AdminUsers', () => {
  let api: Record<'listUsers' | 'createUser' | 'resendInvite' | 'resetMfa', ReturnType<typeof vi.fn>>;

  async function render() {
    await TestBed.inject(AuthService).restore(); // signs in as 'boss' via the fake Amplify
    const fixture = TestBed.createComponent(AdminUsers);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = () => Array.from(el.querySelectorAll('button')) as HTMLButtonElement[];
    const button = (text: string) => buttons().find((b) => b.textContent?.includes(text));
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, button, settle };
  }

  beforeEach(() => {
    api = {
      listUsers: vi.fn().mockResolvedValue({ items: [BOSS, ALICE, BOB] }),
      createUser: vi.fn().mockResolvedValue({ ...BOB, username: 'carol', email: 'carol@x.io' }),
      resendInvite: vi.fn().mockResolvedValue({ username: 'bob', resent: true }),
      resetMfa: vi.fn().mockResolvedValue({ username: 'alice', temporaryPassword: 'Tmp-abc#9' }),
    };
    const amplify = fakeAmplify();
    amplify.fetchAuthSession.mockResolvedValue(session('boss', ['admins']));
    amplify.getCurrentUser.mockResolvedValue({ username: 'boss' });
    TestBed.configureTestingModule({
      providers: [
        { provide: AttendanceApi, useValue: api },
        { provide: AMPLIFY_AUTH, useValue: amplify },
      ],
    });
    TestBed.inject(ConfigService).setForTesting(TEST_CONFIG);
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists users with the right action per status', async () => {
    const { el, button } = await render();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(3);
    expect(el.textContent).toContain('Invited');
    expect(button('Resend invite')).toBeTruthy();
    expect(el.querySelectorAll('button').length).toBeGreaterThan(0);
  });

  it('validates before calling the API', async () => {
    const { fixture, el, button, settle } = await render();
    (fixture.componentInstance as unknown as { username: string }).username = 'x';
    button('Send invite')!.click();
    await settle();
    expect(api.createUser).not.toHaveBeenCalled();
    expect(el.textContent).toContain('User ID must be');
  });

  it('sends an invite, clears the form and reloads the list', async () => {
    const { fixture, el, button, settle } = await render();
    const c = fixture.componentInstance as unknown as { username: string; email: string; isAdmin: boolean };
    c.username = ' carol ';
    c.email = 'carol@x.io';
    c.isAdmin = true;
    button('Send invite')!.click();
    await settle();
    expect(api.createUser).toHaveBeenCalledWith({ username: 'carol', email: 'carol@x.io', isAdmin: true });
    expect(el.textContent).toContain('Invite sent to carol@x.io');
    expect(c.username).toBe('');
    expect(api.listUsers).toHaveBeenCalledTimes(2);
  });

  it('shows the server error when the invite fails', async () => {
    api.createUser.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { error: { message: "User 'carol' already exists." } } }),
    );
    const { fixture, el, button, settle } = await render();
    const c = fixture.componentInstance as unknown as { username: string; email: string };
    c.username = 'carol';
    c.email = 'carol@x.io';
    button('Send invite')!.click();
    await settle();
    expect(el.textContent).toContain("User 'carol' already exists.");
  });

  it('resends an invite', async () => {
    const { el, button, settle } = await render();
    button('Resend invite')!.click();
    await settle();
    expect(api.resendInvite).toHaveBeenCalledWith('bob');
    expect(el.textContent).toContain('Invite re-sent to bob@x.io');
  });

  it('does not offer to reset your own authenticator', async () => {
    const { el } = await render();
    const resets = Array.from(el.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Reset authenticator'),
    );
    expect(resets.length).toBe(1); // alice only; not boss (you) and not bob (still invited)
  });

  it('asks for confirmation, then shows the one-time password once', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { el, button, settle } = await render();
    button('Reset authenticator')!.click();
    await settle();
    expect(confirm).toHaveBeenCalled();
    expect(api.resetMfa).toHaveBeenCalledWith('alice');
    expect(el.querySelector('[data-testid="temp-password"]')?.textContent).toBe('Tmp-abc#9');
    button('Done')!.click();
    await settle();
    expect(el.querySelector('[data-testid="temp-password"]')).toBeNull();
  });

  it('does nothing when the confirmation is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { button, settle } = await render();
    button('Reset authenticator')!.click();
    await settle();
    expect(api.resetMfa).not.toHaveBeenCalled();
  });

  it('shows an error when the list cannot load', async () => {
    api.listUsers.mockRejectedValue(new HttpErrorResponse({ status: 403, error: { error: { message: 'Admins only' } } }));
    const { el } = await render();
    expect(el.textContent).toContain('Admins only');
  });
});
