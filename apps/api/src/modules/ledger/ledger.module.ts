import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit';
import { OutboxModule } from '../../core/outbox';
import { LedgerController } from './ledger.controller';
import { LedgerRepository } from './ledger.repository';
import { LedgerService } from './ledger.service';

/**
 * Cari (c4 §2 `ledger`; F5.6a, US-050, ADR-0020). Bağımlılık yönü `ledger → businesses, connections`
 * (bağlantı varlığı ve temsilci kapsamı salt-okunur SQL, karşı taraf DEFINER ile). Diğer modüller
 * cariye yalnız `LedgerService.postTx` / `reverseTx` ile yazar (F5.3a, F5.4, F5.7a).
 */
@Module({
  imports: [OutboxModule, AuditModule],
  controllers: [LedgerController],
  providers: [LedgerRepository, LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}

/** Worker (F5.3a): otomatik onayın cari borcu; uç yok. */
@Module({
  imports: [OutboxModule, AuditModule],
  providers: [LedgerRepository, LedgerService],
  exports: [LedgerService],
})
export class LedgerWorkerModule {}
