import * as THREE from 'three';
import { TrackClearance } from '../clearance';
import { createBeacons } from '../cityLife';
import { createShipyard } from '../station/shipyard';
import { createHub } from '../station/wheelHub';
import { createRim } from '../station/wheelRim';
import type { Monument, MonumentPlan } from './monument';

/** La estación: una rueda habitada de 1,2 km de diámetro, su eje, los paneles y el astillero. Todo por fuera de la calzada. */
export const STARWHEEL: MonumentPlan = {
  raise(track): Monument {
    const time = { value: 0 }, group = new THREE.Group(), rim = createRim(track, time), hub = createHub(track, new TrackClearance(track), time), yard = createShipyard(track, time), blinks = createBeacons([...rim.beacons, ...hub.beacons]);
    group.add(rim.group, hub.group, yard.group, blinks.group);
    return { group, animate: (seconds) => { time.value = seconds % 900; yard.animate(seconds); blinks.animate(seconds); } };
  },
};
