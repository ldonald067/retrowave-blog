import { format } from 'date-fns';

export function formatDate(date: string | Date, formatStr = 'MMM dd, yyyy'): string {
  if (!date) return '';
  return format(new Date(date), formatStr);
}
