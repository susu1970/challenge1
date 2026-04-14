import fs from 'node:fs/promises';
import path from 'node:path';
import { createSeedData } from './seed';
import type { Database } from '../types';

export class DataStore {
  private db: Database | null = null;

  constructor(private readonly filePath: string) {}

  async init(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      this.db = JSON.parse(raw) as Database;
    } catch {
      this.db = createSeedData();
      await this.persist();
    }
  }

  get data(): Database {
    if (!this.db) {
      throw new Error('Store not initialized');
    }
    return this.db;
  }

  async save(): Promise<void> {
    await this.persist();
  }

  private async persist(): Promise<void> {
    if (!this.db) {
      throw new Error('Store not initialized');
    }
    await fs.writeFile(this.filePath, JSON.stringify(this.db, null, 2), 'utf-8');
  }
}
