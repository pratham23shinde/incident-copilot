import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Live Incident Copilot',
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  {
    path: 'console',
    title: 'Command center · Incident Copilot',
    loadComponent: () => import('./features/overview/overview').then((m) => m.Overview),
  },
  {
    path: 'incidents',
    loadComponent: () => import('./features/feed/feed').then((m) => m.Feed),
  },
  {
    path: 'incidents/:id',
    loadComponent: () => import('./features/detail/detail').then((m) => m.Detail),
  },
  {
    path: 'health',
    loadComponent: () => import('./features/health/health').then((m) => m.Health),
  },
  {
    path: 'runbooks',
    loadComponent: () => import('./features/runbooks/runbooks').then((m) => m.Runbooks),
  },
  {
    path: 'approvals',
    title: 'Approvals · Incident Copilot',
    loadComponent: () => import('./features/approvals/approvals').then((m) => m.Approvals),
  },
  { path: '**', redirectTo: 'incidents' },
];
