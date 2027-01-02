import type { SaveData, TransactionEntry } from './types';

const MAX_TX = 40;

/**
 * Central Economy & Transaction Ledger for Khalilpura: Zindagi (Phase 5).
 * Every income/expense routes through credit() / spend() so wallet and history stay 100% consistent.
 */
export class EconomyManager {
  private txSeq = 1;

  public seedSeq(list?: TransactionEntry[]): void {
    if (!list || list.length === 0) return;
    let maxId = 0;
    for (const t of list) if (t.id > maxId) maxId = t.id;
    this.txSeq = maxId + 1;
  }

  public credit(
    state: SaveData,
    amount: number,
    label: string,
    category: TransactionEntry['category'],
    timeFormatted: string,
  ): void {
    if (amount <= 0) return;
    const rounded = Math.round(amount);
    state.rupees += rounded;
    this.record(state, label, rounded, category, timeFormatted);
  }

  public spend(
    state: SaveData,
    amount: number,
    label: string,
    category: TransactionEntry['category'],
    timeFormatted: string,
  ): boolean {
    const rounded = Math.round(amount);
    if (rounded < 0 || state.rupees < rounded) return false;
    state.rupees -= rounded;
    if (rounded > 0) this.record(state, label, -rounded, category, timeFormatted);
    return true;
  }

  private record(
    state: SaveData,
    label: string,
    amount: number,
    category: TransactionEntry['category'],
    time: string,
  ): void {
    if (!state.transactions) state.transactions = [];
    state.transactions.unshift({
      id: this.txSeq++,
      label,
      amount,
      category,
      day: state.day,
      time,
    });
    if (state.transactions.length > MAX_TX) {
      state.transactions.length = MAX_TX;
    }
  }
}
