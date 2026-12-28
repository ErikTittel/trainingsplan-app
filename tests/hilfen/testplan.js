// Kleiner Plan für die Tests: 8 Wochen, 2 Phasen, 2 Einheiten, jede Art von Erfassungsfeldern.
// Bewusst unabhängig von beispielplan.json, damit dessen Inhalte frei geändert werden können.
// Jeder Aufruf liefert ein neues Objekt, das ein Test beliebig verändern darf.

export function testPlan() {
  return {
    title: "Testplan",
    created: "Dezember 2026",
    startDate: "2027-01-04",
    athlete: { bodyWeightKg: 80 },
    basicIdea: "Grundidee des Testplans",
    assumptions: ["Annahme eins"],
    weeklySchedule: [{ day: "Mo", content: "Kraft am Montag" }],
    weeklyScheduleNotes: ["Hinweis zur Wochenverteilung"],
    safetyRules: [{ title: "Schmerzregel", text: "Bei Schmerz aufhören.", subItems: ["Last senken"] }],
    periodization: {
      phases: [
        { id: "phase1", name: "Grundlage", firstWeek: 1, lastWeek: 4, deloadWeek: 4, notes: ["Technik festigen"] },
        { id: "phase2", name: "Kraft", firstWeek: 5, lastWeek: 8, deloadWeek: 8 }
      ],
      deloadNote: "Entlastung alle vier Wochen"
    },
    workoutGeneralNotes: { breaks: "Pausen nach Bedarf", tempoNotation: "Tempo in Sekunden" },
    phaseProgressionRules: ["Erst Wiederholungen, dann Last"],
    badDayTrafficLightRules: [{ level: "Rot", condition: "Fieber", action: "Pause machen" }],
    notes: [{ title: "Erholung", items: ["Viel schlafen"] }],
    metrics: [{ metric: "Kniebeuge 5 Wdh.", start: "Test in W1", goal: "plus 10 Prozent", ifStalled: "Schlaf prüfen" }],
    finalNote: "Schlussbemerkung des Testplans",
    workouts: [
      {
        id: "e2",
        day: "Do",
        title: "Einheit 2 – Sprung",
        warmup: { duration: "5 Min", steps: ["Seilspringen"] },
        exercises: [
          { id: "sprungblock", name: "Sprungblock", phaseProgression: "50 Kontakte", log: { fields: [] } }
        ]
      },
      {
        id: "e1",
        day: "Mo",
        title: "Einheit 1 – Kraft",
        warmup: { duration: "8 Min", steps: ["Rudern", { title: "Mobilität", items: ["Hüftkreisen"] }] },
        exercises: [
          {
            id: "kniebeuge",
            name: "Kniebeuge",
            rest: "2 min",
            phaseProgression: { phase1: "3×8–10", phase2: "4×5" },
            tempo: { phase1: "3-1-1", phase2: "2-1-X" },
            rpe: "7 → 8",
            why: "Kraft in den Beinen",
            instructions: ["Rücken gerade halten"],
            instructionsNote: "Ablagen im Rack einstellen",
            log: { fields: ["reps", "weight"] }
          },
          { id: "klimmzug", name: "Klimmzug", phaseProgression: "3×5", log: { fields: ["reps", "addedWeight"], step: 1 } },
          { id: "plank", name: "Plank", phaseProgression: "3×30 s", tempo: "statisch", log: { fields: ["seconds"] } }
        ]
      }
    ],
    retiredExercises: [{ id: "alte-uebung", name: "Alte Übung" }]
  };
}

// Protokoll-Dokument mit einem Training je Angabe { date, entries, … }
export function testLog(sessions = [], extra = {}) {
  return {
    app: "trainingsplan-log",
    schema: 4,
    updatedAt: null,
    lastExportAt: null,
    currentWeek: null,
    sessions: Object.fromEntries(sessions.map((session) => {
      const full = {
        id: `${session.date}_e1`, workoutId: "e1", planStart: "2027-01-04", week: 1, phase: "phase1", deload: false,
        updatedAt: `${session.date}T18:00:00.000Z`, ...session
      };
      return [full.id, full];
    })),
    ...extra
  };
}
