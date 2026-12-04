/**
 * Layer registry. To add a data source, create a module in this folder that exports
 * an object with the shape documented in docs/ADDING_A_LAYER.md, then add it below.
 */
import earthquakes from './earthquakes.mjs';
import naturalEvents from './natural-events.mjs';
import flights from './flights.mjs';
import satellites from './satellites.mjs';
import { trainStations, busStops, trainLines } from './transit-static.mjs';
import { ais, trafficIncidents, cameras, custom, transitVehicles } from './url-feeds.mjs';

export const LAYERS = [
  flights, satellites, earthquakes, naturalEvents,
  trainStations, trainLines, busStops, transitVehicles,
  ais, trafficIncidents, cameras, custom,
];

export const LAYERS_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l]));
