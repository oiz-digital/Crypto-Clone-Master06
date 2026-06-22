export function formatPrice(price: string | number | null | undefined, decimals = 2): string {
  if (price === null || price === undefined) return '-';
  const num = typeof price === 'string' ? parseFloat(price) : price;
  if (isNaN(num)) return '-';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatChange(change: string | number | null | undefined): string {
  if (change === null || change === undefined) return '-';
  const num = typeof change === 'string' ? parseFloat(change) : change;
  if (isNaN(num)) return '-';
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(2)}%`;
}

export function formatVolume(vol: string | number | null | undefined): string {
  if (vol === null || vol === undefined) return '-';
  const num = typeof vol === 'string' ? parseFloat(vol) : vol;
  if (isNaN(num)) return '-';
  
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(2)}K`;
  return num.toFixed(2);
}

export function getChangeClass(change: string | number | null | undefined): string {
  if (change === null || change === undefined) return 'text-muted-foreground';
  const num = typeof change === 'string' ? parseFloat(change) : change;
  if (isNaN(num) || num === 0) return 'text-muted-foreground';
  return num > 0 ? 'text-emerald-400' : 'text-red-400';
}

export function formatDate(date: string | Date): string {
  if (!date) return '-';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
