<!--
Letzte Änderung (ältere Stände: Git-Historie)
- Version: 3.3.0 → 4.0.0 (MAJOR: Prinzipien I, III und VI gelockert)
- Begründung: Die Verfassung soll Schutzziele sichern, ohne naheliegende Funktionen auszuschließen.
- I: gilt für die ausgelieferte App; begründete Bibliotheken als lokale Datei und freiwillige Dienste
  nach Wahl des Nutzers sind zulässig.
- II: Aussage zur Hauptansicht nach SPEC.md verschoben.
- III: Planänderungen in der App auf ausdrückliche Aktion zulässig, vorheriger Stand
  wiederherstellbar; Übungs-IDs gelten über Pläne hinweg, Einheiten- und Phasen-IDs je Plan.
- IV: Kernfunktionen benannt, die offline gehen müssen; relative Pfade regelt docs/architektur.md.
- VI: Übertragung zulässig, wenn der Nutzer sie einschaltet; Arbeitsregeln zu daten/ stehen in
  CLAUDE.md.
- Abschnitt „Code-Aufbau“ entfernt (steht in docs/architektur.md).
-->
# Verfassung der Trainingsplan-PWA

Die Verfassung legt nur fest, was unabhängig von einzelnen Funktionen dauerhaft gelten soll. Wie
die Oberfläche aussieht und sich verhält, regelt [SPEC.md](../SPEC.md); eine Änderung dort braucht
keine Verfassungsänderung, solange sie den Prinzipien unten nicht widerspricht.

## Prinzipien

### I. Reines Web ohne Build

- Die ausgelieferte App besteht nur aus HTML, CSS und JavaScript (auch ES-Module), die der Browser
  direkt lädt: KEIN Build, KEIN Framework, KEINE Skripte von fremden Servern.
- Eine einzelne Bibliothek ist zulässig, wenn sie als Datei im Repository liegt, ohne Build läuft
  und ihr Nutzen den Pflegeaufwand deutlich überwiegt (Begründung in `docs/architektur.md`).
- Für den Betrieb der App genügt statisches Hosting: kein eigener Server, keine Anmeldung, keine
  laufenden Kosten. Dienste, die der Nutzer selbst wählt, sind nur als freiwilliger Zusatz zulässig.

**Begründung:** Die App muss ohne Toolchain verständlich und wartbar bleiben – auch mit
Grundkenntnissen.

### II. Im Studio bedienbar

- Mobile-first für iPhone-Breite (ab 320 px ohne horizontales Scrollen); große Touch-Flächen
  (mindestens 44 × 44 CSS-Pixel); auf Armlänge lesbar, Kontraste mindestens WCAG AA; Hell- und
  Dark Mode gleichwertig.
- Was man für die nächste Übung braucht, ist ohne Suchen erreichbar.
- Erfassen ist freiwillig und geht mit wenigen Antippern; das Training funktioniert auch ganz
  ohne Eingabe.

**Begründung:** Die App wird zwischen zwei Sätzen genutzt – mit verschwitzten Händen, wechselndem
Licht und wenig Aufmerksamkeit für Bedienung.

### III. Plan als Daten

- Trainingsinhalte und Planstruktur stehen nur in Plandaten im Format von
  `docs/datenformate.md` (Teil A), nie im Code. Planänderungen sind ohne Codeänderung möglich
  (Regeln: `plan-anleitung.md`).
- Der Plan beschreibt das Soll; erfasste Werte stehen nie im Plan. Die App ändert oder ersetzt
  einen Plan nur auf ausdrückliche Aktion des Nutzers; der vorherige Stand bleibt wiederherstellbar.
- Eine Übungs-ID bezeichnet dauerhaft dieselbe Übung, auch über Pläne hinweg. Sie wird NIE umbenannt
  und NIE für eine andere Übung verwendet. Ein Protokolleintrag gehört zu genau einer Übungs-ID.
- IDs von Einheiten und Phasen sind im Plan eindeutig und bleiben gleich, solange der Plan
  fortgeführt wird; ein neuer Plan darf sie neu vergeben.

**Begründung:** Der Plan soll sich ändern und austauschen lassen, ohne dass erfasste Trainings
ihren Bezug verlieren.

### IV. Offline nutzbar

- Die App ist als PWA installierbar. Nach dem ersten Laden funktionieren Plan ansehen, trainieren,
  erfassen und sichern ohne Netz; nur Zusatzfunktionen dürfen Netz brauchen.
- Ein App-Update erreicht die Nutzer zuverlässig und berührt die Daten des Nutzers (Protokoll,
  selbst geladener Plan) nicht (Mechanik: `docs/architektur.md`).

**Begründung:** Im Studio ist der Empfang oft schlecht; veraltete Caches sind die häufigste
Fehlerquelle bei Service Workern.

### V. Sicherheitsregeln bleiben erreichbar

- Die Sicherheitsregeln des Plans sind in der App jederzeit an klarer Stelle erreichbar und
  werden durch keine Änderung entfernt oder versteckt.

**Begründung:** Hinweise, die im Training nicht auffindbar sind, schützen nicht.

### VI. Daten des Nutzers: lokal, robust, eigene Daten

- Daten des Nutzers – erfasste Werte und sein Plan – liegen auf dem Gerät. Keine Tracker, keine
  Analytics.
- Sie verlassen das Gerät nur durch eine ausdrückliche Aktion des Nutzers oder eine Übertragung (z. B.
  Synchronisation), die er selbst eingeschaltet hat: an ein Ziel seiner Wahl und jederzeit
  abschaltbar. Ohne Übertragung bleibt die App voll nutzbar.
- In diesem Repository liegen nie Daten eines Nutzers.
- Jede Eingabe wird sofort gespeichert; Schließen, Neuladen oder ein App-Update kosten keine Werte.
- Export als Datei und Import daraus sind immer möglich (Sicherung und Gerätewechsel).
- Das gespeicherte Format ist versioniert; ältere Stände werden beim Laden migriert, nie
  verworfen. Einträge zu nicht mehr vorhandenen Übungen bleiben erhalten.
- Die App funktioniert ohne Protokolldaten; kann nicht gespeichert werden, meldet sie das
  sichtbar, statt Eingaben stillschweigend zu verlieren.

**Begründung:** Das Protokoll ist nur etwas wert, wenn es über den ganzen Plan lückenlos bleibt.
Lokale Speicherung ist an Gerät und Browser gebunden – deshalb sind sofortiges Speichern,
Export/Import und Migration Pflicht und kein Komfort.

## Governance

- Diese Verfassung hat Vorrang vor allen anderen Projektdokumenten. Jede Information hat genau ein
  maßgebliches Dokument (Übersicht in `README.md`); andere verweisen darauf, statt sie zu
  wiederholen.
- Vor einer neuen Funktion wird geprüft, ob sie einem Prinzip widerspricht. Nur dann ist die
  Verfassung zu ändern – vor oder zusammen mit der Umsetzung, mit Begründung in der Änderungsnotiz
  am Dateianfang (nur die letzte Änderung; ältere stehen in der Git-Historie).
  Gestaltungsfragen der Oberfläche sind kein Anlass für eine Verfassungsänderung.
- Versionierung nach SemVer: MAJOR für entfernte oder neu definierte Prinzipien, MINOR für neue
  Prinzipien oder Abschnitte, PATCH für Klarstellungen und Formulierungen.

**Version**: 4.0.0 | **Ratified**: 2026-11-14 | **Last Amended**: 2027-01-01
