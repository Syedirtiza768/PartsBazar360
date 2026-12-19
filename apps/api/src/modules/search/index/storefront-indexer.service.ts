/**
 * Keeps `canonical_parts_v4` current while it is being checked against the
 * live index, before the storefront reads it.
 *
 * Off unless `STOREFRONT_INDEX_SHADOW_WRITE=1`. When on, the search outbox
 * calls `shadow()` for each part it has just indexed, and this writes the
 * same part's v4 document.
 *
 * It is a shadow write, so it must never affect what is live:
 *
 *  - `shadow()` never throws. A failed v4 write is logged and counted, the
 *    outbox row is still marked done, and the catch-up pass of the rebuild
 *    job (`--since`) closes the gap before the two indexes are compared.
 *  - It never creates the index. Writing to a missing index would make
 *    OpenSearch create it with a guessed mapping, so a missing index means
 *    "skip", not "write".
 *  - It writes to v4 only.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';
import { PrismaService } from '../../../prisma.service';
import { buildStorefrontDocument } from './storefront-document.builder';
import { STOREFRONT_INDEX } from './storefront-index.schema';
import { VehicleNames, loadStorefrontParts } from './storefront-part.loader';
import { writableIndex } from './storefront-rebuild';

export type StorefrontIndexOutcome = 'INDEXED' | 'DELETED' | 'SKIPPED';

/** Vehicle names are re-read this often, so a new model is picked up. */
const NAMES_TTL_MS = 60 * 60_000;
/** How long "the index is missing" is believed before looking again. */
const MISSING_RECHECK_MS = 60_000;

@Injectable()
export class StorefrontIndexerService {
  private readonly logger = new Logger(StorefrontIndexerService.name);
  private client?: Client;
  private names?: VehicleNames;
  private indexSeen = false;
  private missingUntil = 0;
  private failures = 0;

  constructor(private readonly prisma: PrismaService) {}

  get enabled(): boolean {
    return process.env.STOREFRONT_INDEX_SHADOW_WRITE === '1';
  }

  private search(): Client {
    this.client ??= new Client({
      node: process.env.OPENSEARCH_URL || 'http://opensearch:9200',
    });
    return this.client;
  }

  private async vehicleNames(): Promise<VehicleNames> {
    if (!this.names || Date.now() - this.names.loadedAt > NAMES_TTL_MS) {
      const names = new VehicleNames(this.prisma as any);
      await names.loadModels();
      this.names = names;
    }
    return this.names;
  }

  private async indexExists(): Promise<boolean> {
    if (this.indexSeen) return true;
    if (Date.now() < this.missingUntil) return false;
    const response: any = await this.search().indices.exists({
      index: writableIndex(),
    });
    const exists = Boolean(response?.body ?? response);
    if (exists) this.indexSeen = true;
    else this.missingUntil = Date.now() + MISSING_RECHECK_MS;
    return exists;
  }

  /** Write one part's v4 document, or remove it. Throws on failure. */
  async indexPart(id: string): Promise<StorefrontIndexOutcome> {
    if (!(await this.indexExists())) return 'SKIPPED';
    const names = await this.vehicleNames();
    const [part] = await loadStorefrontParts(this.prisma as any, [id], names);
    const document = part
      ? buildStorefrontDocument(part, { knownModel: names.knownModel })
      : null;
    if (!document) {
      await this.removePart(id);
      return 'DELETED';
    }
    await this.search().index({
      index: writableIndex(),
      id: document.id,
      body: document as Record<string, unknown>,
    });
    return 'INDEXED';
  }

  /** Remove a part's v4 document. Already absent is success. */
  async removePart(id: string): Promise<void> {
    if (!(await this.indexExists())) return;
    try {
      await this.search().delete({ index: writableIndex(), id });
    } catch (error: any) {
      const status = error?.meta?.statusCode ?? error?.statusCode;
      if (status !== 404) throw error;
    }
  }

  /**
   * The outbox's entry point. Does nothing unless the shadow write is on, and
   * never throws.
   */
  async shadow(id: string, operation: 'UPSERT' | 'DELETE'): Promise<void> {
    if (!this.enabled) return;
    try {
      if (operation === 'DELETE') await this.removePart(id);
      else await this.indexPart(id);
    } catch (error: any) {
      this.failures++;
      // The first few, then one in a hundred: a broken index must not flood
      // the worker's log.
      if (this.failures <= 5 || this.failures % 100 === 0) {
        this.logger.warn(
          `Shadow write to ${STOREFRONT_INDEX} failed for ${id} ` +
            `(${this.failures} so far): ${error?.message ?? error}`,
        );
      }
    }
  }
}
