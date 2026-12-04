import { isDemo } from './config';
import { supabaseDriverBackend, supabaseTripSource } from './data/supabaseBackend';
import type { DriverBackend, TripSource } from './data/types';
import { createDemoDriverBackend, demoTripSource } from './demo/demoBackend';

const demoDriver = isDemo ? createDemoDriverBackend() : null;

export const tripSource: TripSource = isDemo ? demoTripSource : supabaseTripSource;
export const driverBackend: DriverBackend = demoDriver ?? supabaseDriverBackend;

/** Demo only: make uploads fail, to watch the offline queue fill and drain. Null outside demo mode. */
export const demoNetwork = demoDriver ? { setOffline: demoDriver.setOffline, isOffline: demoDriver.isOffline } : null;
