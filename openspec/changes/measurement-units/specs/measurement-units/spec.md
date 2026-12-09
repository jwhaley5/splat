# Spec Delta

## Purpose

Show every length and area in the units the person uses, from measurements that are always stored in metres, with one preference per account that both apps follow.

## ADDED Requirements

### Requirement: Measurements are stored in metres
The pipeline, the API and every stored file SHALL keep lengths in metres and areas in square metres; units SHALL be applied only when a value is shown.

#### Scenario: Switching units changes no data
- **WHEN** a user switches from metres to feet and inches
- **THEN** `summary.json`, `status.json`, the scans table and `floorplan.json` are unchanged, and switching back shows exactly the values shown before

### Requirement: A units preference per account
The service SHALL keep one units preference per user, with the values automatic, imperial and metric, defaulting to automatic, and both the phone and the web SHALL use it.

#### Scenario: Default follows the region
- **WHEN** a user who never picked a unit opens a scan on a phone whose region uses the US measurement system
- **THEN** sizes show in feet and inches

#### Scenario: Default elsewhere
- **WHEN** the same user opens a scan on a device whose region uses the metric or UK system
- **THEN** sizes show in metres

#### Scenario: A picked unit syncs
- **WHEN** a user picks metres on the phone
- **THEN** the web shows metres for that user after its next fetch of the settings, whatever the browser's region

#### Scenario: What Automatic chose
- **WHEN** the user opens the units setting with Automatic selected
- **THEN** it says which system Automatic resolves to on this device

#### Scenario: Unknown values refused
- **WHEN** a client sends a settings value the service does not know
- **THEN** the service refuses it and stores nothing

### Requirement: Imperial reads as feet and inches
In imperial, lengths SHALL show as feet and inches rounded to the nearest inch, areas as whole square feet, and errors under a foot as inches to one decimal; no value SHALL show fractions of an inch.

#### Scenario: Room size
- **WHEN** a scan measured 4.48 × 4.19 m and 2.77 m high is shown in imperial
- **THEN** it reads `14′ 8″ × 13′ 9″, 9′ 1″ high`

#### Scenario: Floor area
- **WHEN** a floor area of 18.8 m² is shown in imperial
- **THEN** it reads `202 ft²`

#### Scenario: Alignment error
- **WHEN** an ARKit alignment error of 3.0 cm is shown in imperial
- **THEN** it reads `1.2 in`

#### Scenario: Spoken values
- **WHEN** a screen reader reads a length in feet and inches
- **THEN** it hears the value in words, such as "14 feet 8 inches"

#### Scenario: Scans without scale
- **WHEN** a scan has no real-world scale
- **THEN** its size stays in model units in both systems

### Requirement: Accuracy claims never understate
A stated accuracy bound SHALL be converted by rounding up to the next whole unit shown.

#### Scenario: A 10 cm bound in imperial
- **WHEN** the floor plan's accuracy claim "within about 10 cm" is shown in imperial
- **THEN** it reads "within about 4 in"

### Requirement: Floor plan labels follow the preference
The scan page SHALL draw the floor plan from `floorplan.json` with its lengths, heights and area in the user's units, and SHALL keep the pipeline's `floorplan.svg` as a download.

#### Scenario: Plan in feet
- **WHEN** a user with imperial units opens a scan with a floor plan
- **THEN** every wall label, the area and the wall height on the drawn plan are in feet and inches or square feet

#### Scenario: The file stays the same
- **WHEN** the user downloads the floor plan
- **THEN** they get the pipeline's `floorplan.svg` as before
