import { Global, Injectable, Module } from '@nestjs/common';
import { todayInZone, hourInZone } from '@wirky/shared';
import { env } from '../config/env';

/** Single source of "now", so scheduled behaviour (reminders, escalation) can be time-travel tested. */
@Injectable()
export class Clock {
  private offsetMs = 0;

  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  today(timeZone = env().DEFAULT_TIMEZONE): string {
    return todayInZone(timeZone, this.now());
  }

  hour(timeZone = env().DEFAULT_TIMEZONE): number {
    return hourInZone(timeZone, this.now());
  }

  /** Test helper. */
  travel(ms: number): void {
    this.offsetMs += ms;
  }

  reset(): void {
    this.offsetMs = 0;
  }
}

@Global()
@Module({ providers: [Clock], exports: [Clock] })
export class ClockModule {}
