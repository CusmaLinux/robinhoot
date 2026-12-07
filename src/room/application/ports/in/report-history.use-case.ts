import type { GameReport } from '../../../domain/game-report';
export const REPORT_HISTORY_USE_CASE = Symbol('REPORT_HISTORY_USE_CASE');
export interface ReportHistoryUseCase {
  list(ownerId: string): Promise<GameReport[]>;
  delete(ownerId: string, reportId: string): Promise<boolean>;
  read(ownerId: string, reportId: string): Promise<GameReport | null>;
}
