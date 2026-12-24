import { Bus, Car, MapPin, Plane, Van, type LucideIcon } from 'lucide-react';
import type { ChHubTrip } from '../../../data/hub';

/** How the team travels, as its icon and who leaves: "Van leaves" before, "Van left" after. */
const RIDE: Record<string, [LucideIcon, string]> = { bus: [Bus, 'Bus'], van: [Van, 'Van'], flight: [Plane, 'Flight'], fly: [Plane, 'Flight'], carpool: [Car, 'Carpool'] };
export const rideOf = (t: ChHubTrip): [LucideIcon, string | null] => RIDE[t.transport ?? ''] ?? [MapPin, null];
