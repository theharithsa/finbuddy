import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { ExpenseInbox } from './ExpenseInbox';

vi.mock('./GmailAutomation', () => ({ GmailAutomation: () => null }));
vi.mock('./gmail-bills', () => ({
  gmailBills: async () => [
    { id: '1', title: 'Dinner receipt', scan: async () => ({ key: 'a'.repeat(64), text: 'Dinner' }) },
  ],
}));
vi.mock('./receipt-suggestions', () => ({
  suggestReceipt: () => ({ amount: '1000', date: '2024-01-01', category: 'Food', description: 'Dinner' }),
}));
const user = { getIdToken: async () => 'session' } as User;
const payment = {
  id: 'android-sms-1',
  category: 'Food',
  date: '2024-01-01',
  description: 'Dinner',
  amount: 1000,
  createdAt: '2024-01-01',
};
function start() {
  const calls = vi.fn(async (_path: string, options: RequestInit) =>
    Response.json(options.method === 'GET' ? [] : { id: 'abc', result: 'linked' }),
  );
  vi.stubGlobal('fetch', calls);
  render(<ExpenseInbox user={user} expenses={[payment]} categories={['Food']} />);
  return calls;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('a reviewed SMS link is submitted only after confirmation', async () => {
  const calls = start();
  fireEvent.click(screen.getByText('Import from Gmail'));
  fireEvent.click(screen.getByText('Choose bills manually'));
  fireEvent.click(await screen.findByText('Dinner receipt'));
  const confirm = await screen.findByText('Confirm selection');
  expect(calls).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await screen.findByText(/Bill linked/);
  expect(calls).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(calls.mock.calls[0][1].body))).toMatchObject({
    link: payment.id,
    expense: { amount: 1000 },
  });
});

test('a payment defaults to an equal share and sends only an invitation', async () => {
  const calls = start();
  fireEvent.click(screen.getByText('Friends & Splits'));
  fireEvent.change(screen.getByLabelText(/Split a saved expense/), { target: { value: payment.id } });
  expect((screen.getByLabelText(/Friend.*share/) as HTMLInputElement).value).toBe('500.00');
  fireEvent.change(screen.getByLabelText(/^Friend.s email$/), { target: { value: 'friend@example.test' } });
  fireEvent.change(screen.getByLabelText('Shared note'), { target: { value: 'Meal' } });
  fireEvent.click(screen.getByText('Save split'));
  await waitFor(() => expect(calls).toHaveBeenCalledTimes(4));
  const entries = calls.mock.calls
    .filter(([url]) => url.endsWith('/splits'))
    .filter(([, r]) => r.method === 'POST');
  expect(entries.length).toBe(1);
  expect(entries[0][0]).toBe('/api/v1/inbox/splits');
  expect(JSON.parse(String(entries[0][1].body))).toEqual({
    email: 'friend@example.test',
    total: 1000,
    share: 500,
    label: 'Meal',
    expenseId: payment.id,
  });
});

test('a guest sees a settled historical share without a payment prompt or outstanding balance', async () => {
  const row = {
    id: 'share1',
    direction: 'received',
    state: 'settled',
    other: 'payer@example.test',
    date: '2024-01-01',
    label: 'Dinner',
    total: 1000,
    share: 500,
    paidOn: '2024-01-02',
    offline: true,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Response.json(url.endsWith('/claim') ? { count: 1 } : [row])),
  );
  render(<ExpenseInbox user={user} expenses={[]} categories={['Food']} />);
  fireEvent.click(screen.getByText('Friends & Splits'));
  await screen.findByText('Settled offline on 2024-01-02 · Nothing to pay');
  expect(screen.getByText('To pay').textContent).toContain('₹0.00');
  expect(
    screen.queryByText(/Pay your friend|Waiting for repayment|Record repayment|Email payment link/),
  ).toBeNull();
});

test('the payer can record offline income after a guest link expires', async () => {
  const row = {
    id: 'share2',
    direction: 'sent',
    state: 'pending',
    other: 'guest@example.test',
    date: '2024-01-01',
    label: 'Dinner',
    total: 1000,
    share: 500,
  };
  const calls = vi.fn(async (_url: string, options: RequestInit) =>
    Response.json(options.method === 'GET' ? [row] : {}),
  );
  vi.stubGlobal('fetch', calls);
  render(<ExpenseInbox user={user} expenses={[payment]} categories={['Food']} />);
  fireEvent.click(screen.getByText('Friends & Splits'));
  fireEvent.click(await screen.findByText('Record repayment'));
  expect(screen.queryByText('Copy link')).toBeNull();
  fireEvent.change(screen.getByLabelText('Income received'), { target: { value: 'offline' } });
  fireEvent.change(screen.getByLabelText('Date for new income'), { target: { value: '2024-01-02' } });
  fireEvent.click(screen.getByText(/Confirm ₹500/));
  await waitFor(() => {
    const request = calls.mock.calls.find(([url]) => url.endsWith('/decision'));
    expect(JSON.parse(String(request?.[1].body))).toMatchObject({
      id: row.id,
      action: 'settle',
      paidOn: '2024-01-02',
      offline: true,
    });
  });
});
