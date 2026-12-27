Feature: Import a trip with unusual stop names
  As a trip planner
  I want the import to accept my stop names or tell me what is wrong
  So that one name does not block my whole trip

  Scenario Outline: A stop name that starts with a reserved character
    Given a zip of the sample trip where one stop has the line "name: <name>"
    When I upload the zip on the import page
    Then the import preview opens

    Examples:
      | name             |
      | % Vintage Market |
      | @ Fado House     |
      | `Tile` Museum    |

  Scenario: A file that the app cannot read
    Given a zip of the sample trip where one stop has the line "name: Market: east"
    When I upload the zip on the import page
    Then the page reports the file "day-1.trkip" and line 29

  Scenario: A zip that macOS made
    Given a zip of the sample trip as macOS makes it
    When I upload the zip on the import page
    And I import the previewed trip
    Then the trip "portugal-sample" opens

  Scenario: A new trip where two days have the same date
    Given a zip of the sample trip where two days have the same date
    When I upload the zip on the import page
    Then the preview warns "Two days have the date 2027-05-10"
    When I import the previewed trip
    Then the trip "portugal-sample" opens

  Scenario: A trip that fails the check before the import
    Given a zip of the sample trip where day 2 belongs to the trip "other-trip"
    When I upload the zip on the import page
    Then nobody can import the previewed trip
    And the page shows the reason 'The day 2027-05-11 belongs to another trip.'
