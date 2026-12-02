
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deriveMilestones
} from '../src/scripts/hyrox-milestones.js';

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

const TITLES = [
  'Run 1 km continuously',
  'Run 3 km continuously',
  'Run 5 km continuously',
  'Complete half HYROX simulation',
  'Complete full HYROX simulation',
  'Finish first HYROX race',
  'Achieve sub-90 finish'
];

function makeData() {
  return {
    race: {
      name: 'HYROX Portland',
      targetMinutes: 90
    },
    training: {
      startDate: '2026-11-28',
      weekly: []
    },
    stations: STATIONS.map(name => ({
      name,
      efforts: []
    })),
    milestones: TITLES.map(title => ({
      title,
      completed: false
    })),
    simulations: [],
    simulationProtocols: [],
    raceResults: []
  };
}

function makeWeek(week = 1, longest = 1) {
  return {
    week,
    joggingKm: longest * 2,
    joggingSeconds: longest * 800,
    longestJogKm: longest,
    longestJogSeconds: longest * 400
  };
}

function makeProtocol(
  id = 'test-protocol',
  runKm = 4,
  fraction = 0.5
) {
  return {
    id,
    runKm,
    fullRace: runKm === 8 && fraction === 1,
    stationFractions: Object.fromEntries(
      STATIONS.map(name => [name, fraction])
    )
  };
}

function makeSimulation(overrides = {}) {
  return {
    date: '2026-12-12',
    protocolId: 'test-protocol',
    seconds: 2700,
    completed: true,
    ...overrides
  };
}

function makeRace(overrides = {}) {
  return {
    date: '2027-05-23',
    seconds: 5300,
    completed: true,
    eventType: 'hyrox-race',
    ...overrides
  };
}

function milestone(data, title) {
  return deriveMilestones(data).find(
    item => item.title === title
  );
}

function completed(data, title) {
  return milestone(data, title).completed;
}


// -----------------------------------
// Running milestones
// -----------------------------------

test('empty history awards no milestones', () => {
  const data = makeData();

  assert.equal(
    deriveMilestones(data).filter(m => m.completed).length,
    0
  );
});

test('one kilometer completes first running milestone', () => {
  const data = makeData();

  data.training.weekly = [makeWeek(1, 1)];

  assert.equal(
    completed(data, TITLES[0]),
    true
  );

  assert.equal(
    completed(data, TITLES[1]),
    false
  );
});

test('distance below one kilometer is insufficient', () => {
  const data = makeData();

  data.training.weekly = [makeWeek(1, 0.999)];

  assert.equal(
    completed(data, TITLES[0]),
    false
  );
});

test('three kilometers completes first two running milestones', () => {
  const data = makeData();

  data.training.weekly = [makeWeek(1, 3)];

  assert.equal(completed(data, TITLES[0]), true);
  assert.equal(completed(data, TITLES[1]), true);
  assert.equal(completed(data, TITLES[2]), false);
});

test('five kilometers completes all running milestones', () => {
  const data = makeData();

  data.training.weekly = [makeWeek(1, 5)];

  for (const title of TITLES.slice(0, 3)) {
    assert.equal(completed(data, title), true);
  }
});

test('weekly total cannot substitute for continuous running', () => {
  const data = makeData();

  data.training.weekly = [{
    ...makeWeek(1, 0.3),
    joggingKm: 10,
    joggingSeconds: 4000
  }];

  assert.equal(
    completed(data, TITLES[0]),
    false
  );
});

test('earliest qualifying week is selected', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(5, 2),
    makeWeek(3, 1.2),
    makeWeek(1, 0.3)
  ];

  assert.equal(
    milestone(data, TITLES[0]).achievedWeek,
    3
  );
});

test('later short workouts do not erase earlier milestone', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(1, 3),
    makeWeek(2, 0.5)
  ];

  assert.equal(
    completed(data, TITLES[1]),
    true
  );
});

test('valid exact achievement date is preserved', () => {
  const data = makeData();

  data.training.weekly = [{
    ...makeWeek(1, 1),
    longestJogDate: '2026-12-01'
  }];

  assert.equal(
    milestone(data, TITLES[0]).achievedDate,
    '2026-12-01'
  );
});

test('date outside training week is not assigned', () => {
  const data = makeData();

  data.training.weekly = [{
    ...makeWeek(1, 1),
    longestJogDate: '2026-12-05'
  }];

  const result = milestone(data, TITLES[0]);

  assert.equal(result.completed, true);
  assert.equal(result.achievedWeek, 1);
  assert.equal(result.achievedDate, undefined);
});

test('impossible calendar date is rejected', () => {
  const data = makeData();

  data.training.weekly = [{
    ...makeWeek(1, 1),
    longestJogDate: '2026-02-30'
  }];

  assert.equal(
    milestone(data, TITLES[0]).achievedDate,
    undefined
  );
});

test('invalid running measurements are excluded', () => {
  const invalid = [
    { ...makeWeek(), week: 0 },
    { ...makeWeek(), week: -1 },
    { ...makeWeek(), week: 1.5 },
    { ...makeWeek(), longestJogKm: -1 },
    { ...makeWeek(), longestJogKm: NaN },
    { ...makeWeek(), longestJogKm: Infinity },
    { ...makeWeek(), longestJogKm: '1' },
    { ...makeWeek(), longestJogKm: true },
    { ...makeWeek(), joggingKm: 0 },
    { ...makeWeek(), joggingKm: 0.5 },
    { ...makeWeek(), joggingSeconds: 0 },
    { ...makeWeek(), longestJogSeconds: 0 },
    { ...makeWeek(), longestJogSeconds: 99999 }
  ];

  for (const row of invalid) {
    const data = makeData();
    data.training.weekly = [row];

    assert.equal(
      completed(data, TITLES[0]),
      false
    );
  }
});


// -----------------------------------
// Simulation milestones
// -----------------------------------

test('valid half simulation awards half milestone', () => {
  const data = makeData();

  data.simulationProtocols = [makeProtocol()];
  data.simulations = [makeSimulation()];

  assert.equal(completed(data, TITLES[3]), true);
  assert.equal(completed(data, TITLES[4]), false);
});

test('valid full simulation awards both simulation milestones', () => {
  const data = makeData();

  data.simulationProtocols = [
    makeProtocol('test-protocol', 8, 1)
  ];

  data.simulations = [makeSimulation()];

  assert.equal(completed(data, TITLES[3]), true);
  assert.equal(completed(data, TITLES[4]), true);
});

test('incomplete simulation awards no milestone', () => {
  const data = makeData();

  data.simulationProtocols = [makeProtocol()];

  data.simulations = [
    makeSimulation({ completed: false })
  ];

  assert.equal(completed(data, TITLES[3]), false);
});

test('DNF simulation awards no milestone', () => {
  const data = makeData();

  data.simulationProtocols = [makeProtocol()];

  data.simulations = [
    makeSimulation({ status: 'DNF' })
  ];

  assert.equal(completed(data, TITLES[3]), false);
});

test('unknown protocol awards no milestone', () => {
  const data = makeData();

  data.simulations = [makeSimulation()];

  assert.equal(completed(data, TITLES[3]), false);
});

test('insufficient running distance blocks half simulation', () => {
  const data = makeData();

  data.simulationProtocols = [
    makeProtocol('test-protocol', 3.99, 0.5)
  ];

  data.simulations = [makeSimulation()];

  assert.equal(completed(data, TITLES[3]), false);
});

test('omitted station blocks half simulation', () => {
  const data = makeData();

  const protocol = makeProtocol();

  protocol.stationFractions.Row = 0;

  data.simulationProtocols = [protocol];
  data.simulations = [makeSimulation()];

  assert.equal(completed(data, TITLES[3]), false);
});

test('missing station fraction blocks milestone', () => {
  const data = makeData();

  const protocol = makeProtocol();

  delete protocol.stationFractions.Row;

  data.simulationProtocols = [protocol];
  data.simulations = [makeSimulation()];

  assert.equal(completed(data, TITLES[3]), false);
});

test('invalid station fractions block milestones', () => {
  for (const fraction of [-1, 1.1, NaN, Infinity, '0.5', true]) {
    const data = makeData();

    const protocol = makeProtocol();

    protocol.stationFractions.Row = fraction;

    data.simulationProtocols = [protocol];
    data.simulations = [makeSimulation()];

    assert.equal(completed(data, TITLES[3]), false);
  }
});

test('simulation chooses earliest qualifying date', () => {
  const data = makeData();

  data.simulationProtocols = [makeProtocol()];

  data.simulations = [
    makeSimulation({ date: '2026-12-19' }),
    makeSimulation({ date: '2026-12-12' })
  ];

  assert.equal(
    milestone(data, TITLES[3]).achievedDate,
    '2026-12-12'
  );
});

test('invalid simulation date is rejected', () => {
  const data = makeData();

  data.simulationProtocols = [makeProtocol()];

  data.simulations = [
    makeSimulation({ date: '2026-02-30' })
  ];

  assert.equal(completed(data, TITLES[3]), false);
});

test('legacy half simulation remains supported', () => {
  const data = makeData();

  data.simulationProtocols = [{
    id: 'half-open',
    fullRace: false
  }];

  data.simulations = [
    makeSimulation({ protocolId: 'half-open' })
  ];

  assert.equal(completed(data, TITLES[3]), true);
  assert.equal(completed(data, TITLES[4]), false);
});

test('legacy full simulation remains supported', () => {
  const data = makeData();

  data.simulationProtocols = [{
    id: 'full-open',
    fullRace: true
  }];

  data.simulations = [
    makeSimulation({ protocolId: 'full-open' })
  ];

  assert.equal(completed(data, TITLES[4]), true);
});

test('simulation before training start is rejected', () => {
  const data = makeData();

  data.simulationProtocols = [makeProtocol()];

  data.simulations = [
    makeSimulation({ date: '2026-11-27' })
  ];

  assert.equal(completed(data, TITLES[3]), false);
});


// -----------------------------------
// Actual race milestones
// -----------------------------------

test('completed HYROX race awards finish milestone', () => {
  const data = makeData();

  data.raceResults = [
    makeRace({ seconds: 6000 })
  ];

  assert.equal(completed(data, TITLES[5]), true);
  assert.equal(completed(data, TITLES[6]), false);
});

test('sub-90 race awards both race milestones', () => {
  const data = makeData();

  data.raceResults = [
    makeRace({ seconds: 5399 })
  ];

  assert.equal(completed(data, TITLES[5]), true);
  assert.equal(completed(data, TITLES[6]), true);
});

test('exactly 90 minutes is not sub-90', () => {
  const data = makeData();

  data.raceResults = [
    makeRace({ seconds: 5400 })
  ];

  assert.equal(completed(data, TITLES[5]), true);
  assert.equal(completed(data, TITLES[6]), false);
});

test('incomplete race does not award milestones', () => {
  const data = makeData();

  data.raceResults = [
    makeRace({ completed: false })
  ];

  assert.equal(completed(data, TITLES[5]), false);
  assert.equal(completed(data, TITLES[6]), false);
});

test('DNF race does not award milestones', () => {
  const data = makeData();

  data.raceResults = [
    makeRace({ status: 'DNF' })
  ];

  assert.equal(completed(data, TITLES[5]), false);
});

test('non-HYROX event does not award race milestones', () => {
  const data = makeData();

  data.raceResults = [
    makeRace({ eventType: 'training' })
  ];

  assert.equal(completed(data, TITLES[5]), false);
});

test('full simulation is not treated as official race', () => {
  const data = makeData();

  data.simulationProtocols = [
    makeProtocol('test-protocol', 8, 1)
  ];

  data.simulations = [
    makeSimulation({ seconds: 5000 })
  ];

  assert.equal(completed(data, TITLES[4]), true);
  assert.equal(completed(data, TITLES[5]), false);
  assert.equal(completed(data, TITLES[6]), false);
});


// -----------------------------------
// Data integrity
// -----------------------------------

test('existing completed milestone is preserved', () => {
  const data = makeData();

  data.milestones[0] = {
    title: TITLES[0],
    completed: true,
    achievedDate: '2026-12-01'
  };

  assert.deepEqual(
    milestone(data, TITLES[0]),
    data.milestones[0]
  );
});

test('unknown milestone remains unchanged', () => {
  const data = makeData();

  const custom = {
    title: 'Custom future achievement',
    completed: false
  };

  data.milestones.push(custom);

  assert.deepEqual(
    milestone(data, custom.title),
    custom
  );
});

test('milestone calculation does not mutate input', () => {
  const data = makeData();

  data.training.weekly = [
    makeWeek(3, 5),
    makeWeek(1, 1)
  ];

  data.simulationProtocols = [makeProtocol()];
  data.simulations = [makeSimulation()];

  const before = structuredClone(data);

  deriveMilestones(data);

  assert.deepEqual(data, before);
});

test('repeated milestone calculation is identical', () => {
  const data = makeData();

  data.training.weekly = [makeWeek(1, 3)];

  assert.deepEqual(
    deriveMilestones(data),
    deriveMilestones(data)
  );
});
