import type { Bootstrap, LearnerValue, Position } from '../shared/model';

export class ApiError extends Error {
  constructor(message: string, public code: string, public current?: LearnerValue) { super(message); }
}

export async function bootstrap(): Promise<Bootstrap> {
  const response = await fetch('/api/bootstrap', { cache: 'no-store' });
  if (!response.ok) throw new Error('Не удалось открыть лабораторию. Проверь, что локальный сервер работает.');
  return response.json() as Promise<Bootstrap>;
}

export class Api {
  constructor(private token: string) {}
  put<T>(path: string, body: unknown) { return this.send<T>('PUT', path, body); }
  delete<T>(path: string) { return this.send<T>('DELETE', path, {}); }
  private async send<T>(method: 'PUT' | 'DELETE', path: string, body: unknown, refresh = true): Promise<T> {
    let response: Response;
    try { response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': this.token }, body: JSON.stringify(body) }); }
    catch { throw new ApiError('Сервер недоступен. Текст пока только в этой вкладке.', 'network_error'); }
    if (response.status === 403 && refresh) {
      try { this.token = (await bootstrap()).csrfToken; } catch { throw new ApiError('Сервер недоступен. Повтори сохранение после запуска.', 'network_error'); }
      return this.send(method, path, body, false);
    }
    const data = await response.json() as T & { message?: string; code?: string; current?: LearnerValue };
    if (!response.ok) throw new ApiError(data.message ?? 'Не удалось сохранить.', data.code ?? 'server_error', data.current);
    return data;
  }
  save(body: { key: string; value: string; expectedVersion: number; mutationId: string }) { return this.put<LearnerValue>('/api/values', body); }
  position(position: Position) { return this.put<Position>('/api/position', position); }
}

export function downloadText(name: string, value: string) {
  const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
