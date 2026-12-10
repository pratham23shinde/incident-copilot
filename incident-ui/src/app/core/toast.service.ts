import { Injectable, signal } from '@angular/core';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  message: string;
  action?: ToastAction;
}

/** Short, dismissible messages. An action (such as Undo) stays until the toast times out. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private seq = 0;
  readonly toasts = signal<Toast[]>([]);

  show(message: string, action?: ToastAction, ms = 6000): void {
    const id = ++this.seq;
    this.toasts.update((list) => [...list.slice(-2), { id, message, action }]);
    setTimeout(() => this.dismiss(id), ms);
  }

  run(toast: Toast): void {
    toast.action?.run();
    this.dismiss(toast.id);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
