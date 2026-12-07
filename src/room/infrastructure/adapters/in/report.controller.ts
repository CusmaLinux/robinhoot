import { GameReportDto } from './report-response.dto';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../../auth/infrastructure/adapters/in/current-user.decorator';
import type { CurrentUserData } from '../../../../auth/infrastructure/adapters/in/current-user.decorator';
import { REPORT_HISTORY_USE_CASE } from '../../../application/ports/in/report-history.use-case';
import type { ReportHistoryUseCase } from '../../../application/ports/in/report-history.use-case';

@ApiTags('reports')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description:
    'A valid account token is required; room credentials grant no history access.',
})
@Controller('reports')
export class ReportController {
  constructor(
    @Inject(REPORT_HISTORY_USE_CASE)
    private readonly reports: ReportHistoryUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'List only the authenticated account’s completed reports, newest first',
  })
  @ApiOkResponse({
    type: [GameReportDto],
    description:
      'Version-1 or version-2 report documents; empty array when no owned reports exist.',
  })
  list(@CurrentUser() user: CurrentUserData) {
    return this.reports.list(user.userId);
  }
  @Get(':id')
  @ApiOperation({
    summary:
      'Reopen an owned report independently of its source quiz or live room',
  })
  @ApiOkResponse({
    type: GameReportDto,
    description:
      'The original version-1 or version-2 report, including quiz snapshot, shared ranks and question counts.',
  })
  @ApiBadRequestResponse({ description: 'Report ID must be a UUID.' })
  @ApiNotFoundResponse({
    description:
      'Report does not exist or belongs to another account, including for admins.',
  })
  async read(
    @CurrentUser() user: CurrentUserData,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const report = await this.reports.read(user.userId, id.toLowerCase());
    if (!report) throw this.notFound();
    return report;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Permanently remove an owned report from history' })
  @ApiNoContentResponse({ description: 'The saved report was deleted.' })
  @ApiBadRequestResponse({ description: 'Report ID must be a UUID.' })
  @ApiNotFoundResponse({
    description:
      'Report is missing, already deleted or belongs to another account.',
  })
  async delete(
    @CurrentUser() user: CurrentUserData,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    const deleted = await this.reports.delete(user.userId, id.toLowerCase());
    if (!deleted) throw this.notFound();
  }

  private notFound() {
    return new NotFoundException({
      statusCode: 404,
      code: 'REPORT_NOT_FOUND',
      message: 'Report not found',
    });
  }
}
