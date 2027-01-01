import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { Splits } from './Splits';
import { ExpenseInbox } from './ExpenseInbox';

const deployment = vi.hoisted(() => ({ firebaseEnvironment: 'preprod' }));
vi.mock('@/lib/firebase-environment', () => deployment);
vi.mock('./GmailAutomation', () => ({ GmailAutomation: () => null }));
vi.mock('./gmail-bills', () => ({
  gmailBills: async () => ({
    items: [
      {
        id: '1',
        sender: 'Cafe',
        date: '1 Jan',
        title: 'Dinner receipt',
        scan: async () => ({ key: 'a'.repeat(64), text: 'Dinner', body: 'Paid ₹1000', attachment: false }),
      },
    ],
  }),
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
test('production offers splits without starting Gmail authorization', () => {
  deployment.firebaseEnvironment = 'prod';
  const open = vi.fn();
  render(<ExpenseInbox user={user} expenses={[]} categories={[]} onSplits={open} />);
  expect(screen.queryByText('Import from Gmail')).toBeNull();
  fireEvent.click(screen.getByText('Friends & Splits'));
  expect(open).toHaveBeenCalledOnce();
});

function start(split = false) {
  const calls = vi.fn(async (_path: string, options: RequestInit) =>
    Response.json(options.method === 'GET' ? [] : { id: 'abc', result: 'linked' }),
  );
  vi.stubGlobal('fetch', calls);
  render(
    split ? (
      <Splits user={user} expenses={[payment]} />
    ) : (
      <ExpenseInbox user={user} expenses={[payment]} categories={['Food']} onSplits={() => {}} />
    ),
  );
  return calls;
}
afterEach(() => {
  deployment.firebaseEnvironment = 'preprod';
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
  expect(screen.getByText('Paid ₹1000')).toBeTruthy();
  fireEvent.click(confirm);
  await screen.findByText(/Bill linked/);
  expect(calls).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(calls.mock.calls[0][1].body))).toMatchObject({
    link: payment.id,
    expense: { amount: 1000 },
  });
});

test('a payment defaults to an equal share and sends only an invitation', async () => {
  const calls = start(true);

  fireEvent.change(screen.getByLabelText(/Split a saved expense/), { target: { value: payment.id } });
  expect(screen.getAllByText(/₹500/).length).toBeGreaterThan(0);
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
    friends: [{ email: 'friend@example.test' }],
    mode: 'equal',
    total: 1000,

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
  render(<Splits user={user} expenses={[]} />);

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
  render(<Splits user={user} expenses={[payment]} />);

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

test('two different percentages leave the remainder with the payer', async () => {
  const calls = start(true);
  fireEvent.change(screen.getByLabelText('Split a saved expense'), { target: { value: payment.id } });
  fireEvent.click(screen.getByText('+ Add friend'));
  fireEvent.click(screen.getByText('Percent %'));
  const inputs = screen.getAllByLabelText('Share (%)');
  const emails = screen.getAllByLabelText('Friend’s email');
  fireEvent.change(screen.getByLabelText('Shared note'), { target: { value: 'Dinner' } });
  for (const i of [0, 1]) {
    fireEvent.change(emails[i], { target: { value: 'friend' + i + '@example.test' } });
    fireEvent.change(inputs[i], { target: { value: '50' } });
  }
  expect((screen.getByText('Save split') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(inputs[0], { target: { value: '20' } });
  expect(screen.getByText('Your share · 30%')).toBeTruthy();
  fireEvent.click(screen.getByText('Save split'));
  await waitFor(() =>
    expect(calls.mock.calls.some(([url, opts]) => url.endsWith('splits') && opts.method === 'POST')).toBe(
      true,
    ),
  );
  const saved = calls.mock.calls.find(([url, opts]) => url.endsWith('splits') && opts.method === 'POST');
  expect(JSON.parse(String(saved?.[1].body))).toMatchObject({
    mode: 'percent',
    friends: [{ value: 20 }, { value: 50 }],
  });
});

test('back to bills discards a preview without adding an expense', async () => {
  const calls = start();
  fireEvent.click(screen.getByText('Import from Gmail'));
  fireEvent.click(screen.getByText('Choose bills manually'));
  fireEvent.click(await screen.findByText('Dinner receipt'));
  fireEvent.click(await screen.findByText(/Back to bills/));
  expect(screen.queryByText('Paid ₹1000')).toBeNull();
  expect(screen.getByText('Dinner receipt')).toBeTruthy();
  expect(calls).not.toHaveBeenCalled();
});

test('equal repayments require a separate confirmation and never reuse a linked credit', async () => {
  const row = {
    id: 'a',
    direction: 'sent',
    state: 'pending',
    other: 'a@example.test',
    date: '2024-01-01',
    label: 'Lunch',
    total: 900,
    share: 300,
    source: payment.id,
  };
  const settled = {
    ...row,
    id: 'b',
    state: 'settled',
    other: 'b@example.test',
    paidOn: '2024-01-02',
    incomeId: 'paid',
  };
  const calls = vi.fn(async (_url: string, o: RequestInit) =>
    Response.json(o.method === 'GET' ? [row, settled] : {}),
  );
  vi.stubGlobal('fetch', calls);
  render(
    <Splits
      user={user}
      expenses={[payment]}
      income={[{ id: 'paid', name: 'Already linked', date: '2024-01-02', amountPaise: 30000 }]}
    />,
  );
  fireEvent.click(await screen.findByText('Record repayment'));
  const control = screen.getByLabelText('Income received') as HTMLSelectElement;
  expect(control.value).toBe('');
  expect(control.textContent).not.toContain('Already linked');
  fireEvent.change(control, { target: { value: 'offline' } });
  fireEvent.change(screen.getByLabelText('Date for new income'), { target: { value: '2024-01-02' } });
  fireEvent.click(screen.getByText(/Confirm ₹300/));
  await waitFor(() =>
    expect(
      JSON.parse(String(calls.mock.calls.find(([u]) => u.endsWith('/decision'))?.[1].body)),
    ).toMatchObject({ id: 'a', distinct: true, offline: true }),
  );
});
