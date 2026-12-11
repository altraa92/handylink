import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webSrc = path.resolve(__dirname, '../../web/src');

function readAllFiles(dir: string): string {
  if (!fs.existsSync(dir)) return '';
  let out = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out += readAllFiles(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) out += `\n// === ${full} ===\n` + fs.readFileSync(full, 'utf8');
  }
  return out;
}

describe('T18 — Frontend Admin Panel', () => {
  it('exports AdminPanelPage from admin feature barrel', () => {
    const barrel = fs.readFileSync(path.join(webSrc, 'features/admin/index.ts'), 'utf8');
    expect(barrel).toContain('AdminPanelPage');
  });

  it('implements KPIs overview, KYC 60s presigned preview & decision, Bookings manual transfer approve/reject, and Disputes resolution + write-off', () => {
    const code = readAllFiles(path.join(webSrc, 'features/admin'));
    expect(code).toContain('/api/v1/admin/kpis');
    expect(code).toContain('/api/v1/admin/kyc/pending');
    expect(code).toContain('/doc-url');
    expect(code).toContain('/decision');
    expect(code).toContain('/api/v1/admin/bookings');
    expect(code).toContain('approve-manual-payment');
    expect(code).toContain('reject-manual-payment');
    expect(code).toContain('/api/v1/admin/disputes');
    expect(code).toContain('/resolve');
    expect(code).toContain('/write-off');
    expect(code).toContain('openedAfterRelease');
    expect(code).toContain('LoadingSkeleton');
    expect(code).toContain('EmptyState');
    expect(code).toContain('ErrorState');
    expect(code).not.toMatch(/:\s*any\b/);
  });

  it('implements Payouts disburse & CSV export, Live Ledger Viewer with Delta badge, Webhook Log & Replay, Users PII Erasure, and Audit Logs', () => {
    const code = readAllFiles(path.join(webSrc, 'features/admin'));
    expect(code).toContain('/api/v1/admin/payouts');
    expect(code).toContain('/disburse');
    expect(code).toContain('/api/v1/admin/payouts/export.csv');
    expect(code).toContain('apiDownloadText');
    expect(code).toContain('/api/v1/admin/ledger');
    expect(code).toContain('deltaMinor');
    expect(code).toContain('/api/v1/admin/webhooks');
    expect(code).toContain('dead_lettered');
    expect(code).toContain('/replay');
    expect(code).toContain('/api/v1/admin/users');
    expect(code).toContain('/erase');
    expect(code).toContain('/api/v1/admin/audit-logs');
  });
});
