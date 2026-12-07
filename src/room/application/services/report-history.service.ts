import { Inject, Injectable } from '@nestjs/common';
import { REPORT_HISTORY_PORT } from '../ports/out/report-history.port';
import type { ReportHistoryPort } from '../ports/out/report-history.port';
import type { ReportHistoryUseCase } from '../ports/in/report-history.use-case';

@Injectable()
export class ReportHistoryService implements ReportHistoryUseCase {
  constructor(
    @Inject(REPORT_HISTORY_PORT) private readonly history: ReportHistoryPort,
  ) {}
  list(ownerId: string) {
    return this.history.listOwned(ownerId);
  }
  delete(ownerId: string, reportId: string) {
    return this.history.deleteOwned(ownerId, reportId);
  }
  read(ownerId: string, reportId: string) {
    return this.history.findOwned(ownerId, reportId);
  }
}
