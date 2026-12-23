import Dexie, { Table } from 'dexie';
import LZString from 'lz-string';

export interface SyncQueueRecord {
  id?: number;
  event: string;
  payload: any;
  timestamp: number;
}

export interface KeyValRecord {
  key: string;
  value: any;
}

export interface PayloadRecord {
  id: string;
  data: string;
  svg?: string;
  isCompressed?: boolean;
  originalSize?: number;
  checksum?: string;
  payloadLength?: number;
}

export interface AdvisorThreadRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: any[];
  pinned?: boolean;
  tags?: string[];
}

export class AppDB extends Dexie {
  payloads!: Table<PayloadRecord>;
  syncQueue!: Table<SyncQueueRecord>;
  keyval!: Table<KeyValRecord>;
  advisorThreads!: Table<AdvisorThreadRecord>;

  constructor() {
    super('seaflow-db');
    this.version(1).stores({ payloads: 'id' });
    this.version(2).stores({
      payloads: 'id',
      syncQueue: '++id, event, timestamp'
    });
    this.version(3).stores({
      payloads: 'id',
      syncQueue: '++id, event, timestamp',
      keyval: 'key'
    });
    this.version(4).stores({
      payloads: 'id',
      syncQueue: '++id, event, timestamp',
      keyval: 'key',
      advisorThreads: 'id, updatedAt'
    });

    const COMPRESSION_THRESHOLD = 250 * 1024; // 250 KB

    this.payloads.hook('creating', (_primKey, obj: PayloadRecord) => {
      if (obj && typeof obj.data === 'string' && obj.data.length > COMPRESSION_THRESHOLD && !obj.isCompressed) {
        obj.originalSize = obj.data.length;
        obj.data = LZString.compressToUTF16(obj.data);
        obj.isCompressed = true;
      }
    });

    this.payloads.hook('updating', (modifications: any, _primKey, _obj: PayloadRecord) => {
      if (modifications.data && typeof modifications.data === 'string' && modifications.data.length > COMPRESSION_THRESHOLD && !modifications.isCompressed) {
        return {
          ...modifications,
          originalSize: modifications.data.length,
          data: LZString.compressToUTF16(modifications.data),
          isCompressed: true
        };
      }
      return modifications;
    });

    this.payloads.hook('reading', (obj: PayloadRecord) => {
      if (obj && obj.isCompressed && typeof obj.data === 'string') {
        const decompressed = LZString.decompressFromUTF16(obj.data) || LZString.decompress(obj.data);
        return { ...obj, data: decompressed || obj.data };
      }
      return obj;
    });
  }
}

export const db = new AppDB();
