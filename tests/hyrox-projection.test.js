
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  projectRace
} from '../src/scripts/hyrox-projection.js';

const STATIONS = [
  'SkiErg',
  'Sled Push',
  'Sled Pull',
  'Burpee Broad Jumps',
  'Row',
  'Farmers Carry',
  'Sandbag Lunges',
  'Wall Balls'
];

const STATION_TIMES = [
  240, 180, 240, 300,
  240, 120, 240, 240
];

function makeWeek(
  week = 1,
  km = 5,
  pace = 360,
  longest = 1
) {
  return {
    week,
    joggingKm: km,
    joggingSeconds: km * pace,
    longestJogKm: longest,
    longestJogSeconds: longest * pace
  };
}

function makeData() {
  return {
    race: {
      targetMinutes: 90
    },
    training: {
      startDate: '2026-11-28',
      weekly: [makeWeek()]
    },
    stations: STATIONS.map((name, i) => ({
      name,
      efforts: [{
        date: '2026-12-01',
        seconds: STATION_TIMES[i],
        avgBpm: 145
      }]
    })),
    simulations: [],
    simulationProtocols: []
  };
}

function makeProtocol(
  runKm = 8,
  fraction = 1,
  roxzoneSeconds = 360
) {
  return {
    id: 'test-protocol',
    runKm,
    fullRace: runKm === 8 && fraction === 1,
    stationFractions: Object.fromEntries(
      STATIONS.map(name => [name, fraction])
    ),
    roxzoneSeconds
  };
}

function makeSimulation(overrides = {}) {
  return {
    date: '2026-12-06',
    protocolId: 'test-protocol',
    seconds: 6000,
    completed: true,
    ...overrides
  };
}

function calibrationData() {
  const data = makeData();

  data.training.weekly = [
    makeWeek(1),
    makeWeek(2),
    makeWeek(3)
  ];

  data.simulationProtocols = [
    makeProtocol()
  ];

  return data;
}

function approximately(actual, expected, tolerance = 1e-8) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `Expected ${expected}, received ${actual}`
  );
}


// -----------------------------------
// Insufficient data
// -----------------------------------

test('empty running history produces no projection', () => {
  const data = makeData();
  data.training.weekly = [];

  assert.deepEqual(projectRace(data), []);
});

test('missing station performance prevents projection', () => {
  const data = makeData();
  data.stations[0].efforts = [];

  assert.deepEqual(projectRace(data), []);
});

test('fewer than eight stations prevents projection', () => {
  const data = makeData();
  data.stations.pop();

  assert.deepEqual(projectRace(data), []);
});

test('short jogging intervals permit potential only', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(1, 5, 360, 0.3)
  ];

  const row = projectRace(data)[0];

  assert.equal(row.ready, false);
  assert.equal(row.expected, null);
  assert.ok(row.potential > 0);
});

test('one kilometer establishes readiness', () => {
  const row = projectRace(makeData())[0];

  assert.equal(row.ready, true);
  assert.ok(row.expected > 0);
});

test('previous endurance achievement preserves readiness', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(1, 5, 360, 2),
    makeWeek(2, 3, 350, 0.5)
  ];

  const row = projectRace(data).at(-1);

  assert.equal(row.ready, true);
  assert.ok(row.expected > 0);
});


// -----------------------------------
// Mathematical calculations
// -----------------------------------

test('running pace is calculated correctly', () => {
  const row = projectRace(makeData())[0];

  approximately(row.pace, 360);
});

test('eight kilometer running time is correct', () => {
  const row = projectRace(makeData())[0];

  approximately(row.runSeconds, 2880);
});

test('combined station personal records are correct', () => {
  const row = projectRace(makeData())[0];

  approximately(
    row.stationSeconds,
    STATION_TIMES.reduce((a, b) => a + b, 0)
  );
});

test('default transition allowance is six minutes', () => {
  const row = projectRace(makeData())[0];

  assert.equal(row.roxzoneSeconds, 360);
});

test('PR-based potential is calculated correctly', () => {
  const row = projectRace(makeData())[0];

  approximately(
    row.potential,
    2880 + 1800 + 360
  );
});

test('fatigue-adjusted estimate is calculated correctly', () => {
  const row = projectRace(makeData())[0];

  approximately(
    row.expected,
    2880 * 1.05 + 1800 * 1.10 + 360
  );
});

test('custom valid projection configuration is applied', () => {
  const data = makeData();

  data.projection = {
    minimumRunFactor: 1.10,
    stationFactor: 1.20,
    roxzoneSeconds: 240
  };

  const row = projectRace(data)[0];

  approximately(
    row.expected,
    2880 * 1.10 + 1800 * 1.20 + 240
  );
});

test('recent jogging measurements receive greater weight', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(1, 5, 420),
    makeWeek(2, 5, 360)
  ];

  const row = projectRace(data).at(-1);

  const expectedPace =
    (0.8 * 5 * 420 + 5 * 360)
    / (0.8 * 5 + 5);

  approximately(row.pace, expectedPace);
});

test('recency weighting accounts for missing weeks', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(1, 5, 420),
    makeWeek(4, 5, 360)
  ];

  const row = projectRace(data).at(-1);

  const weight = 0.8 ** 3;

  approximately(
    row.pace,
    (weight * 5 * 420 + 5 * 360)
    / (weight * 5 + 5)
  );
});


// -----------------------------------
// Historical isolation and PRs
// -----------------------------------

test('fastest eligible station effort is selected', () => {
  const data = makeData();

  data.stations[0].efforts.push({
    date: '2026-12-02',
    seconds: 200
  });

  const row = projectRace(data)[0];

  assert.equal(row.prs[0], 200);
});

test('slower station effort does not replace PR', () => {
  const data = makeData();

  data.stations[0].efforts.push({
    date: '2026-12-02',
    seconds: 300
  });

  assert.equal(projectRace(data)[0].prs[0], 240);
});

test('future station performances do not alter historical projection', () => {
  const data = makeData();

  data.training.weekly.push(makeWeek(2));

  data.stations[0].efforts.push({
    date: '2026-12-05',
    seconds: 200
  });

  const rows = projectRace(data);

  assert.equal(rows[0].prs[0], 240);
  assert.equal(rows[1].prs[0], 200);
});

test('future running data does not alter historical projection', () => {
  const data = makeData();

  const original = projectRace(data)[0];

  data.training.weekly.push(
    makeWeek(2, 10, 300, 3)
  );

  assert.deepEqual(
    projectRace(data)[0],
    original
  );
});

test('station effort before training start is excluded', () => {
  const data = makeData();

  data.stations[0].efforts.push({
    date: '2026-11-27',
    seconds: 100
  });

  assert.equal(projectRace(data)[0].prs[0], 240);
});

test('invalid station durations are excluded', () => {
  const data = makeData();

  for (const seconds of [
    0, -1, NaN, Infinity, true, '100'
  ]) {
    data.stations[0].efforts.push({
      date: '2026-12-02',
      seconds
    });
  }

  assert.equal(projectRace(data)[0].prs[0], 240);
});

test('impossible station calendar date is rejected', () => {
  const data = makeData();

  data.training.weekly.push(makeWeek(20));

  data.stations[0].efforts.push({
    date: '2027-02-30',
    seconds: 100
  });

  assert.equal(
    projectRace(data).at(-1).prs[0],
    240
  );
});


// -----------------------------------
// Simulation calibration
// -----------------------------------

test('no simulations produce neutral calibration', () => {
  const row = projectRace(makeData())[0];

  assert.equal(row.calibration, 1);
  assert.equal(row.calibrationCount, 0);
});

test('full simulation calibrates a later week', () => {
  const data = calibrationData();

  data.simulations = [makeSimulation()];

  const row = projectRace(data).at(-1);

  assert.equal(row.calibrationCount, 1);

  approximately(
    row.calibration,
    6000 / (2880 * 1.05 + 1800 * 1.10 + 360)
  );

  approximately(row.expected, 6000);
});

test('same-week simulation cannot calibrate projection', () => {
  const data = calibrationData();

  data.simulations = [makeSimulation()];

  const rows = projectRace(data);

  assert.equal(rows[1].calibrationCount, 0);
  assert.equal(rows[2].calibrationCount, 1);
});

test('future simulation cannot alter earlier projection', () => {
  const data = calibrationData();

  data.simulations = [
    makeSimulation({ date: '2027-01-01' })
  ];

  for (const row of projectRace(data)) {
    assert.equal(row.calibrationCount, 0);
  }
});

test('simulation requires prior readiness', () => {
  const data = calibrationData();

  data.training.weekly[0] = makeWeek(
    1, 5, 360, 0.3
  );

  data.simulations = [makeSimulation()];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('half simulation has half race coverage', () => {
  const data = calibrationData();

  data.simulationProtocols = [
    makeProtocol(4, 0.5, 180)
  ];

  data.simulations = [
    makeSimulation({ seconds: 3000 })
  ];

  const row = projectRace(data).at(-1);

  assert.equal(row.calibrationCount, 1);
  approximately(row.calibrationCoverages[0], 0.5);
  approximately(row.expected, 6000);
});

test('unknown simulation protocol is ignored', () => {
  const data = calibrationData();

  data.simulations = [
    makeSimulation({ protocolId: 'unknown' })
  ];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('incomplete simulation is excluded from calibration', () => {
  const data = calibrationData();

  data.simulations = [
    makeSimulation({ completed: false })
  ];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('DNF simulation is excluded from calibration', () => {
  const data = calibrationData();

  data.simulations = [
    makeSimulation({ status: 'DNF' })
  ];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('invalid simulation duration is excluded', () => {
  const data = calibrationData();

  data.simulations = [
    makeSimulation({ seconds: -10 })
  ];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('invalid simulation protocol fractions are excluded', () => {
  const data = calibrationData();

  data.simulationProtocols[0].stationFractions.Row = 1.5;

  data.simulations = [makeSimulation()];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('incomplete protocol definition is excluded', () => {
  const data = calibrationData();

  data.simulationProtocols = [
    makeProtocol(4, 0.5, 180)
  ];

  delete data.simulationProtocols[0].stationFractions.Row;

  data.simulations = [makeSimulation()];

  assert.equal(
    projectRace(data).at(-1).calibrationCount,
    0
  );
});

test('expected estimate cannot fall below PR potential', () => {
  const data = calibrationData();

  data.simulations = [
    makeSimulation({ seconds: 2000 })
  ];

  const row = projectRace(data).at(-1);

  assert.equal(row.expected, row.potential);
});


// -----------------------------------
// Configuration and data integrity
// -----------------------------------

test('invalid decay is rejected or safely replaced', () => {
  const data = makeData();

  data.training.weekly.push(makeWeek(2));

  data.projection = {
    decay: NaN
  };

  const rows = projectRace(data);

  assert.ok(
    rows.every(row =>
      Number.isFinite(row.pace) &&
      Number.isFinite(row.potential)
    )
  );
});

test('negative transition allowance is rejected or replaced', () => {
  const data = makeData();

  data.projection = {
    roxzoneSeconds: -360
  };

  const rows = projectRace(data);

  assert.ok(
    rows.every(row => row.roxzoneSeconds >= 0)
  );
});

test('projection does not mutate input data', () => {
  const data = calibrationData();

  data.simulations = [makeSimulation()];

  const original = structuredClone(data);

  projectRace(data);

  assert.deepEqual(data, original);
});

test('repeated projection is identical', () => {
  const data = calibrationData();

  assert.deepEqual(
    projectRace(data),
    projectRace(data)
  );
});

test('projection rows are ordered chronologically', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(3),
    makeWeek(1),
    makeWeek(2)
  ];

  assert.deepEqual(
    projectRace(data).map(row => row.week),
    [1, 2, 3]
  );
});
