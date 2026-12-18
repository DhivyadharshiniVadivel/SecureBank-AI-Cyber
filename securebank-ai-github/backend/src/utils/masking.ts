export function maskAccountNumber(accountNumber: string): string {
  const clean = String(accountNumber || '').trim();
  if (clean.length <= 4) return clean;
  return `•••• •••• ${clean.slice(-4)}`;
}

export function generateAccountNumber(): string {
  const suffix = Math.floor(10000000 + Math.random() * 90000000);
  return `10${suffix}`;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
