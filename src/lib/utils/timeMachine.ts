import type { TimeMachine, TimeMachinePhase } from '$lib/types';

export const TIME_MACHINE_PHASE_LABELS: Record<TimeMachinePhase, string> = {
  upcoming: 'Próximamente',
  editable: 'Editable',
  sealed: 'Sellada',
  opened: 'Abierta'
};

export function todayISODate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateOnly(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function daysUntilDate(dateStr: string, today = todayISODate()): number {
  const target = parseDateOnly(dateStr);
  const current = parseDateOnly(today);
  return Math.round((target.getTime() - current.getTime()) / 86400000);
}

export function getTimeMachinePhase(machine: TimeMachine, today = todayISODate()): TimeMachinePhase {
  if (today < machine.start_date) return 'upcoming';
  if (today < machine.seal_date) return 'editable';
  if (today < machine.open_date) return 'sealed';
  return 'opened';
}

export function formatTimeMachineDate(dateStr: string): string {
  return parseDateOnly(dateStr).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function formatDayCount(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

export function getOpeningCountdownLabel(openDate: string, today = todayISODate()): string {
  const days = daysUntilDate(openDate, today);
  if (days > 0) return `Apertura en ${formatDayCount(days)}`;
  if (days === 0) return 'Se abre hoy';
  return 'Máquina abierta';
}

export function getPhaseCountdownLabel(machine: TimeMachine, today = todayISODate()): string {
  const phase = getTimeMachinePhase(machine, today);
  if (phase === 'upcoming') {
    return `Editable en ${formatDayCount(daysUntilDate(machine.start_date, today))}`;
  }
  if (phase === 'editable') {
    return `Se encapsula en ${formatDayCount(daysUntilDate(machine.seal_date, today))}`;
  }
  if (phase === 'sealed') {
    return `Se abre en ${formatDayCount(daysUntilDate(machine.open_date, today))}`;
  }
  return 'Contenido revelado';
}

export type TimeMachineAlertTier = 'month' | 'week' | 'day' | 'opened';

export interface TimeMachineAlert {
  tier: TimeMachineAlertTier;
  type: 'urgent' | 'warning' | 'info';
  title: string;
  message: string;
}

export function getTimeMachineAlert(machine: TimeMachine, today = todayISODate()): TimeMachineAlert | null {
  const days = daysUntilDate(machine.open_date, today);

  if (days <= 0) {
    return {
      tier: 'opened',
      type: 'urgent',
      title: '¡Máquina del tiempo abierta!',
      message: `"${machine.name}" ya está disponible.`
    };
  }
  if (days === 1) {
    return {
      tier: 'day',
      type: 'urgent',
      title: 'Máquina del tiempo: se abre mañana',
      message: `"${machine.name}" se abre el ${formatTimeMachineDate(machine.open_date)}.`
    };
  }
  if (days <= 7) {
    return {
      tier: 'week',
      type: 'warning',
      title: 'Máquina del tiempo: falta menos de una semana',
      message: `"${machine.name}" se abre en ${formatDayCount(days)}.`
    };
  }
  if (days <= 30) {
    return {
      tier: 'month',
      type: 'warning',
      title: 'Máquina del tiempo: falta menos de un mes',
      message: `"${machine.name}" se abre en ${formatDayCount(days)}.`
    };
  }
  return null;
}
