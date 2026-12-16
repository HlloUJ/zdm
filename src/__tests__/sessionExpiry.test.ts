import { afterEach, expect, it, vi } from 'vitest';
import router from '@/router';
import { adminFeedback } from '@/components/foundation/feedback/adminFeedback';
import { logout } from '@/services/auth';
import { request, SESSION_EXPIRED_MESSAGE, SessionExpiredError, setAuthToken } from '@/services/http';

vi.mock('@/components/foundation/feedback/adminFeedback', () => ({
  adminFeedback: { warning: vi.fn() },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  window.localStorage.clear();
});

it('shows the session expiry toast and replaces the current route with login', () => {
  const replace = vi.spyOn(router, 'replace').mockResolvedValue(undefined);
  window.dispatchEvent(new Event('zdm-auth-session-cleared'));
  expect(adminFeedback.warning).toHaveBeenCalledWith(SESSION_EXPIRED_MESSAGE);
  expect(replace).toHaveBeenCalledWith('/login');
});

const unauthorized = { ok: false, status: 401, json: async () => ({ code: 401 }) };

it('leaves feedback and navigation to the logout button even if logout returns 401', async () => {
  const replace = vi.spyOn(router, 'replace').mockResolvedValue(undefined);
  setAuthToken('active');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(unauthorized));

  await logout();

  expect(adminFeedback.warning).not.toHaveBeenCalled();
  expect(replace).not.toHaveBeenCalled();
  expect(window.localStorage.getItem('zdm-admin-token')).toBeNull();
});

it.each(['during', 'after'])('ignores a late 401 %s logout but warns on the next session expiry', async (when) => {
  const replace = vi.spyOn(router, 'replace').mockResolvedValue(undefined);
  setAuthToken('old');
  let finishLogout!: () => void;
  const pending = new Promise<void>((resolve) => { finishLogout = resolve; });
  let failOldRequest!: () => void;
  const delayed = new Promise<void>((resolve) => { failOldRequest = resolve; });
  vi.stubGlobal('fetch', vi.fn()
    .mockImplementationOnce(async () => {
      await delayed;
      return unauthorized;
    })
    .mockImplementationOnce(async () => {
      await pending;
      return { ok: true, json: async () => ({ code: 0, data: true }) };
    })
    .mockResolvedValue(unauthorized));
  const old = request('/admin/auth/contexts');
  const exiting = logout();
  if (when === 'after') {
    finishLogout();
    await exiting;
  }
  failOldRequest();
  await expect(old).rejects.toBeInstanceOf(SessionExpiredError);
  finishLogout();
  await exiting;
  expect(adminFeedback.warning).not.toHaveBeenCalled();
  expect(replace).not.toHaveBeenCalled();

  setAuthToken('new');
  await expect(request('/admin/auth/contexts')).rejects.toBeInstanceOf(SessionExpiredError);
  expect(adminFeedback.warning).toHaveBeenCalledExactlyOnceWith(SESSION_EXPIRED_MESSAGE);
  expect(replace).toHaveBeenCalledExactlyOnceWith('/login');
});
