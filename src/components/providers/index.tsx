'use client';

import type { ReactNode } from 'react';
import { ConfirmProvider } from './confirm-provider';
import { EnvironmentProvider } from './environment-provider';
import { SliceRunProvider } from './slice-run-provider';
import { TaskProvider } from './task-provider';
import { ToastProvider } from './toast-provider';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <EnvironmentProvider>
          <TaskProvider>
            <SliceRunProvider>{children}</SliceRunProvider>
          </TaskProvider>
        </EnvironmentProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
