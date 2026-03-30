Feature: F1.4 Export Engine
  As a trip planner
  I want to export my trips as .trkip files
  So that I can share, back up, or edit them externally

  Background:
    Given the SQLite database is initialized with the F1.2 schema
    And a trip "japan-2026" exists with 3 days, 8 items, 2 destinations, and tags "japan" and "food"

  # --- Core Export Pipeline ---

  Rule: Persisted trips are exported as serialized .trkip files

    Scenario: Export a complete trip
      When I export trip "japan-2026"
      Then the export status is "complete"
      And the result contains a file "trip.trkip"
      And the result contains files "day-1.trkip", "day-2.trkip", "day-3.trkip"
      And each file contains valid YAML frontmatter and markdown body

    Scenario: Export preserves all trip metadata
      When I export trip "japan-2026"
      Then the trip file contains the correct name, slug, start_date, end_date, home_currency, and status
      And the trip file contains 2 destinations in sort_order
      And the trip file contains tags "japan" and "food" in the frontmatter

    Scenario: Export preserves all day and item data
      When I export trip "japan-2026"
      Then each day file contains the correct date, day_number, title, and cities
      And each day file contains items with preserved IDs, types, names, times, locations, and costs

  Rule: Extra fields round-trip without loss

    Scenario: Export reconstructs unknown frontmatter keys
      Given trip "japan-2026" was imported with extra frontmatter key "weather_api" set to "openmeteo"
      When I export trip "japan-2026"
      Then the trip file frontmatter contains "weather_api: openmeteo"

  Rule: Costs are exported as-is (no minor-unit conversion)

    Scenario: Export preserves cost amounts unchanged
      Given an item has cost amount 1250 and currency "JPY"
      When I export the trip containing that item
      Then the exported item cost amount is 1250

  # --- Export Options ---

  Rule: File extension is configurable

    Scenario: Export with default .trkip extension
      When I export trip "japan-2026"
      Then all filenames end with ".trkip"

    Scenario: Export with .trkip.md extension
      When I export trip "japan-2026" with option md set to true
      Then all filenames end with ".trkip.md"

  Rule: Day filtering limits exported days

    Scenario: Export specific days only
      When I export trip "japan-2026" with option days set to [1, 3]
      Then the result contains "trip.trkip", "day-1.trkip", and "day-3.trkip"
      And the result does not contain "day-2.trkip"
      And dayCount is 2

    Scenario: Export with empty days filter exports nothing but trip
      When I export trip "japan-2026" with option days set to []
      Then the result contains only "trip.trkip"
      And dayCount is 0

  # --- Verification ---

  Rule: Optional verification detects round-trip mismatches

    Scenario: Verification passes on clean export
      When I export trip "japan-2026" with option verify set to true
      Then the verification result passed is true
      And mismatches is empty

    Scenario: Verification catches field mismatch
      Given the reverse mapper intentionally corrupts the trip name
      When I export trip "japan-2026" with option verify set to true
      Then the verification result passed is false
      And mismatches contains an entry for field "name" in file "trip.trkip"

  # --- Zip Download ---

  Rule: Export result can be downloaded as a zip archive

    Scenario: Download trip as zip
      Given I have exported trip "japan-2026"
      When I download the result as a zip
      Then a zip file named "japan-2026.zip" is produced
      And the zip contains a folder "japan-2026/"
      And the folder contains "trip.trkip" and all day files

  # --- Round-Trip Fidelity ---

  Rule: Export and re-import produces identical data

    Scenario: Full round-trip fidelity
      Given a .trkip folder with a trip and 3 days
      And the folder is imported into the database
      When I export the imported trip
      And I re-import the exported files into a fresh database
      Then the re-imported trip matches the original import field-by-field
      And all destinations, days, items, and tags are identical

  # --- Error Handling ---

  Rule: Exporting a non-existent trip throws an error

    Scenario: Export non-existent trip
      When I attempt to export trip "nonexistent-trip"
      Then an error is thrown with message indicating trip not found

  # --- Pinia Store ---

  Rule: Export store manages phase transitions

    Scenario: Store tracks export phases
      When I trigger exportTrip via the store for "japan-2026"
      Then the phase transitions through "exporting" to "complete"
      And the result is stored in state

    Scenario: Store tracks zip download phase
      Given an export result is stored in the store
      When I trigger downloadAsZip via the store
      Then the phase transitions through "zipping" to "complete"

    Scenario: Store resets to idle
      Given an export is complete
      When I reset the store
      Then the phase is "idle"
      And result is null
      And error is null
