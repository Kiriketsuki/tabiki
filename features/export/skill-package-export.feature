Feature: Skill Package Export
  As a trip planner
  I want to export my trip as an AI skill package
  So that any AI tool can generate valid .trkip day files for my trip

  Background:
    Given a trip "japan-spring-2026" exists with 3 destinations
    And the trip has 5 planned days with items

  Rule: Package contains all required files

    Scenario: Export produces complete skill package
      When I export the skill package for "japan-spring-2026"
      Then the package contains "README.md"
      And the package contains "skill.md"
      And the package contains "context/schema.md"
      And the package contains "context/trip.trkip"
      And the package contains 5 files under "context/existing/"

  Rule: skill.md is a self-contained agent prompt

    Scenario: skill.md includes format rules and trip context
      When I export the skill package for "japan-spring-2026"
      Then "skill.md" contains a role instruction section
      And "skill.md" contains format generation rules
      And "skill.md" contains a minimal example trip and day file
      And "skill.md" contains the trip metadata inline
      And "skill.md" contains a summary of all 5 existing days

    Scenario: skill.md includes user prompt when provided
      When I export the skill package with prompt "Plan days 6-8, focus on food"
      Then "skill.md" contains a "User Request" section
      And the section includes "Plan days 6-8, focus on food"

    Scenario: skill.md omits user request section when no prompt given
      When I export the skill package without a prompt
      Then "skill.md" does not contain a "User Request" section

  Rule: schema.md is the format cheatsheet

    Scenario: schema.md matches the F1.6 cheatsheet
      When I export the skill package
      Then "context/schema.md" is identical to the .trkip format cheatsheet

  Rule: Trip context files are valid .trkip

    Scenario: Exported trip and day files parse cleanly
      When I export the skill package for "japan-spring-2026"
      And I parse "context/trip.trkip" through the import engine
      And I parse each file under "context/existing/" through the import engine
      Then all files pass validation without errors

  Rule: Zip download bundles the package

    Scenario: Download as zip
      When I export and download the skill package as zip
      Then a zip file is downloaded named "trkip-skill.zip"
      And the zip contains all package files under "trkip-skill/"

  Rule: Clipboard copies flattened text

    Scenario: Copy to clipboard produces delimited text
      When I export and copy the skill package to clipboard
      Then the clipboard contains all file contents
      And each file is delimited by "======== FILE: [path] ========"

    Scenario: Clipboard fails gracefully when API unavailable
      Given the clipboard API is unavailable
      When I attempt to copy the skill package to clipboard
      Then an error message is shown to the user

  Rule: Edge cases

    Scenario: Trip with no planned days
      Given a trip "empty-trip" exists with 0 planned days
      When I export the skill package for "empty-trip"
      Then the package contains no files under "context/existing/"
      And "skill.md" indicates no days are planned yet
