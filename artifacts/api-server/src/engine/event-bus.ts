import { EventEmitter } from "events";
import type { TradeResult, BookOrder, OrderBookDelta, MarketTicker, MatchResult } from "./types";

export interface EngineEvents {
  "trade:executed": TradeResult;
  "order:created": BookOrder;
  "order:updated": { order: BookOrder; status: string };
  "order:cancelled": { orderId: string; userId: string; symbol: string; reason: string };
  "order:filled": { orderId: string; userId: string; symbol: string };
  "orderbook:delta": OrderBookDelta;
  "ticker:updated": MarketTicker;
  "market:halted": { symbol: string; reason: string };
  "market:resumed": { symbol: string };
  "wallet:updated": { userId: string; coin: string; available: string; locked: string };
  "engine:error": { context: string; error: Error };
}

type EventKey = keyof EngineEvents;
type EventHandler<K extends EventKey> = (payload: EngineEvents[K]) => void;

class TypedEventBus extends EventEmitter {
  on<K extends EventKey>(event: K, listener: EventHandler<K>): this {
    return super.on(event, listener);
  }

  once<K extends EventKey>(event: K, listener: EventHandler<K>): this {
    return super.once(event, listener);
  }

  off<K extends EventKey>(event: K, listener: EventHandler<K>): this {
    return super.off(event, listener);
  }

  emit<K extends EventKey>(event: K, payload: EngineEvents[K]): boolean {
    return super.emit(event, payload);
  }
}

export const eventBus = new TypedEventBus();
eventBus.setMaxListeners(200);
