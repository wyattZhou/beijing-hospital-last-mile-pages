(() => {
  "use strict";

  const data = window.BEIJING_METRO_DATA;
  if (!data) return;

  const { stations, lines, schedules, transfers, sampleDates, source, sourceUrl } = data;
  const byId = new Map(stations.map((station, index) => [station.id, index]));
  const byName = new Map(stations.map((station) => [station.name, station]));
  const byAlias = new Map();
  for (const station of stations) {
    for (const alias of station.aliases || []) {
      if (!byAlias.has(alias)) byAlias.set(alias, station);
    }
  }
  const transferCosts = stations.map(() => new Map());
  for (const [station, arriving, leaving, minutes] of transfers) {
    transferCosts[station].set(`${arriving}|${leaving}`, minutes);
  }
  const tripIndex = new Map();
  const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

  function find(name) {
    if (typeof name !== "string") return undefined;
    const label = name.trim();
    const trimmed = label.replace(/站$/, "");
    return byName.get(label) || byName.get(trimmed) || byAlias.get(label) || byAlias.get(trimmed);
  }

  function readMinutes(input) {
    if (typeof input !== "string") return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(input.trim());
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
  }

  function timetable(day) {
    if (tripIndex.has(day)) return tripIndex.get(day);

    const index = stations.map(() => []);
    for (const [line, direction, state, serviceStops, packed] of schedules[day]) {
      const width = serviceStops.length * 2;
      const times = new Uint16Array(packed.length / 2);
      for (let i = 0; i < times.length; i += 1) {
        times[i] = BASE64.indexOf(packed[i * 2]) * 64 + BASE64.indexOf(packed[i * 2 + 1]);
      }
      const tripCount = times.length / width;
      for (let at = 0; at < serviceStops.length - 1; at += 1) {
        const departures = Array.from({ length: tripCount }, (_, trip) => trip * width)
          .sort((a, b) => times[a + 2 * at + 1] - times[b + 2 * at + 1]);
        index[serviceStops[at]].push({
          line, direction, state, serviceStops, times, departures, at,
        });
      }
    }
    tripIndex.set(day, index);
    return index;
  }

  function boardingDelay(label, pattern) {
    if (label.state === null) return 0;
    if (label.line === pattern.line) return 1;
    const minutes = transferCosts[label.station].get(`${label.state}|${pattern.state}`);
    return minutes === undefined ? Infinity : Math.ceil(minutes);
  }

  function nextDeparture(pattern, ready) {
    const { times, departures, at } = pattern;
    let low = 0;
    let high = departures.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (times[departures[middle] + at * 2 + 1] < ready) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function rank(a, b) {
    return a.minute - b.minute || a.changes - b.changes;
  }

  function enqueue(queue, label) {
    let child = queue.length;
    queue.push(label);
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (rank(queue[parent], label) <= 0) break;
      queue[child] = queue[parent];
      child = parent;
    }
    queue[child] = label;
  }

  function dequeue(queue) {
    const first = queue[0];
    const last = queue.pop();
    if (!queue.length) return first;
    let parent = 0;
    let child = 1;
    while (child < queue.length) {
      if (child + 1 < queue.length && rank(queue[child + 1], queue[child]) < 0) child += 1;
      if (rank(last, queue[child]) <= 0) break;
      queue[parent] = queue[child];
      parent = child;
      child = parent * 2 + 1;
    }
    queue[parent] = last;
    return first;
  }

  // A single timetable search provides every destination on the network.
  // Keep only the most recent origin/time to avoid rebuilding the same heap
  // for each of the 65 campus markers.
  let latest;
  function route(fromId, toId, departure = "08:30", { day = "weekday" } = {}) {
    const from = byId.get(fromId);
    const to = byId.get(toId);
    const start = readMinutes(departure);
    const supportedDay = Object.prototype.hasOwnProperty.call(sampleDates, day);
    if (from === undefined || to === undefined || start === null || !supportedDay) return null;
    if (from === to) {
      const station = stations[from];
      return {
        minutes: 0, stops: [{ name: station.name, coordinates: station.coordinates, minutes: 0, line: "" }],
        legs: [], source, sourceUrl, date: sampleDates[day],
      };
    }

    if (!latest || latest.from !== from || latest.start !== start || latest.day !== day) {
      latest = { from, start, day, destinations: search(from, start, day) };
    }
    const destination = latest.destinations[to];
    if (!destination) return null;
    return explainJourney(destination, start, sampleDates[day]);
  }

  function search(from, start, day) {
    const index = timetable(day);
    const initial = { station: from, state: null, line: null, minute: start, changes: 0, previous: null };
    const best = stations.map(() => new Map());
    const queue = [initial];
    best[from].set(null, initial);
    const destinations = [];
    while (queue.length) {
      const label = dequeue(queue);
      if (best[label.station].get(label.state) !== label) continue;
      // The first label popped for a station is the optimum for alighting.
      // Other states at the same station can still improve onward transfers.
      if (!destinations[label.station]) destinations[label.station] = label;

      for (const pattern of index[label.station]) {
        const { line, state, serviceStops, times, departures, at } = pattern;
        const ready = label.minute + boardingDelay(label, pattern);
        if (!Number.isFinite(ready)) continue;
        const first = nextDeparture(pattern, ready);
        if (first === departures.length) continue;
        const until = times[departures[first] + (serviceStops.length - 1) * 2];
        const changes = label.changes + Number(label.state !== null);
        for (let i = first; i < departures.length; i += 1) {
          const trip = departures[i];
          const boarded = times[trip + at * 2 + 1];
          // A later train cannot improve on the first train once it departs after that train terminates.
          if (i !== first && boarded >= until) break;
          for (let stopAt = at + 1; stopAt < serviceStops.length; stopAt += 1) {
            const station = serviceStops[stopAt];
            const minute = times[trip + stopAt * 2];
            const current = best[station].get(state);
            if (current && (current.minute < minute || (current.minute === minute && current.changes <= changes))) continue;
            const next = {
              station, state, line, minute, changes, previous: label, pattern, trip, stopAt, boarded, ready,
            };
            best[station].set(state, next);
            enqueue(queue, next);
          }
        }
      }
    }
    return destinations;
  }

  function explainJourney(destination, start, date) {
    const path = [];
    for (let label = destination; label.previous; label = label.previous) path.unshift(label);

    const origin = stations[path[0].previous.station];
    const stops = [{ name: origin.name, coordinates: origin.coordinates, minutes: 0, line: path[0].line }];
    const legs = [];
    for (const step of path) {
      const { line, pattern, trip, stopAt, boarded, ready, minute, previous } = step;
      const first = stops[stops.length - 1];
      if (legs.length) first.transfer = true;
      for (let i = pattern.at + 1; i <= stopAt; i += 1) {
        const station = stations[pattern.serviceStops[i]];
        stops.push({
          name: station.name,
          coordinates: station.coordinates,
          minutes: pattern.times[trip + i * 2] - start,
          line,
        });
      }
      legs.push({
        line,
        direction: pattern.direction,
        from: first.name,
        to: stations[step.station].name,
        boardMinute: boarded,
        alightMinute: minute,
        rideMinutes: minute - boarded,
        transferMinutes: ready - previous.minute,
        waitMinutes: boarded - ready,
      });
    }
    return { minutes: destination.minute - start, stops, legs, source, sourceUrl, date };
  }

  window.BeijingMetro = {
    stations, find, route, lines, sampleDates, source, sourceUrl, coordinateSystem: "WGS84",
  };
})();
