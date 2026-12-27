import { Module } from '@nestjs/common';
import { SettingsModule } from '../../modules/settings';
import { AuditController } from './audit.controller';
import { AuditReadService } from './audit-read.service';

/** Audit okuma ucu (F6.2). Yazıcı `AuditModule` ayrı kalır (her modül yalnız yazıcıyı içe alır). */
@Module({
  imports: [SettingsModule],
  controllers: [AuditController],
  providers: [AuditReadService],
})
export class AuditReadModule {}
