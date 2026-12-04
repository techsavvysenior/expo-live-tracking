/**
 * Delivery lifecycle. The same table of allowed moves is enforced in
 * Postgres (`advance_trip` in the migration), so the app and the database
 * can never disagree about what comes next.
 */
export const TRIP_STATUSES = ['assigned', 'to_pickup', 'at_pickup', 'to_dropoff', 'arrived', 'delivered', 'cancelled'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const NEXT: Record<TripStatus, TripStatus[]> = {
  assigned: ['to_pickup', 'cancelled'],
  to_pickup: ['at_pickup', 'cancelled'],
  at_pickup: ['to_dropoff', 'cancelled'],
  to_dropoff: ['arrived', 'cancelled'],
  arrived: ['delivered'],
  delivered: [],
  cancelled: [],
};

export const canAdvance = (from: TripStatus, to: TripStatus) => NEXT[from].includes(to);

/** Location is shared only while the driver is actually moving the order. */
export const isSharingStatus = (s: TripStatus) => s === 'to_pickup' || s === 'at_pickup' || s === 'to_dropoff' || s === 'arrived';

export const isFinished = (s: TripStatus) => s === 'delivered' || s === 'cancelled';

export const STATUS_COPY: Record<TripStatus, { title: string; customer: string; driverAction?: string }> = {
  assigned: { title: 'Driver assigned', customer: 'Your driver will start shortly.', driverAction: 'Start pickup' },
  to_pickup: { title: 'Heading to pickup', customer: 'Your driver is picking up your order.', driverAction: 'At pickup' },
  at_pickup: { title: 'At pickup', customer: 'Your order is being collected.', driverAction: 'Order collected' },
  to_dropoff: { title: 'On the way', customer: 'Your order is on its way.', driverAction: 'Arrived' },
  arrived: { title: 'Arrived', customer: 'Your driver is outside.', driverAction: 'Mark delivered' },
  delivered: { title: 'Order complete', customer: 'Handed over. Enjoy your order!' },
  cancelled: { title: 'Cancelled', customer: 'This delivery was cancelled.' },
};

/** Steps shown in the customer's progress tracker. */
export const STEPS: { status: TripStatus; label: string }[] = [
  { status: 'to_pickup', label: 'Pickup' },
  { status: 'to_dropoff', label: 'On the way' },
  { status: 'arrived', label: 'Arrived' },
  { status: 'delivered', label: 'Delivered' },
];

export function stepIndex(status: TripStatus): number {
  switch (status) {
    case 'assigned':
    case 'to_pickup':
    case 'at_pickup':
      return 0;
    case 'to_dropoff':
      return 1;
    case 'arrived':
      return 2;
    case 'delivered':
      return 3;
    case 'cancelled':
      return -1;
  }
}
